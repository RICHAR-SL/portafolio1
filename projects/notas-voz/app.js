/**
 * app.js — Sistema de Notas por Voz
 * ════════════════════════════════════════════════════════════════
 *
 * ARQUITECTURA:
 *
 *  ┌──────────────────────────────────────────────────────────┐
 *  │  FASE EDGE  — Escucha pasiva + detección "Activar Notas" │
 *  │  Web Speech API en modo continuo, sin grabar audio.      │
 *  ├──────────────────────────────────────────────────────────┤
 *  │  FASE FOG   — Grabación del dictado del operario.        │
 *  │  SpeechRecognition sigue activo, ahora en modo "nota".   │
 *  │  Timer de silencio de 2s para cortar automáticamente.    │
 *  ├──────────────────────────────────────────────────────────┤
 *  │  FASE CLOUD — Procesamiento y almacenamiento.            │
 *  │  STT ya completado. Clasificación automática de la nota. │
 *  │  Persistencia en localStorage (simula DB).               │
 *  └──────────────────────────────────────────────────────────┘
 *
 * PALABRA CLAVE: "Activar Notas" (normalizada, case-insensitive)
 * SILENCIO:      2 000 ms sin nueva transcripción → guardar nota
 * STORAGE:       localStorage — clave "voiceNotes"
 */
/**
 * app.js — Sistema de Notas por Voz (Flujo Continuo Optimizado)
 * Procesa la palabra clave y captura el dictado de inmediato si vienen en la misma frase.
 */
/**
 * app.js — Sistema de Notas por Voz (Arquitectura Edge/Fog/Cloud)
 * Control total por voz: Activación por comando y Cierre manual inmediato.
 */
// ════════════════════════════════════════════════════════════════
// CONFIGURACIÓN DEL RECONOCIMIENTO DE VOZ Y COMANDOS DE CONTROL
// ════════════════════════════════════════════════════════════════

// Suponiendo que tienes tus variables globales declaradas arriba:
// let notes = []; (o tu estructura de almacenamiento)
/**
 * app.js — Sistema de Notas por Voz (Versión Final Corregida)
 * Arquitectura Edge/Fog/Cloud con Control Total por Voz y Lógica Difusa.
 */

"use strict";

// ════════════════════════════════════════════════════════════════
// CONFIGURACIÓN Y PALABRAS CLAVE (Líneas iniciales)
// ════════════════════════════════════════════════════════════════
const WAKE_WORDS    = ["activar notas", "activar", "activate notes"];
const CLOSE_WORDS   = ["guardar reporte", "guardar nota", "finalizar"];
const CANCEL_WORDS  = ["detener", "no guardar", "cancelar", "borrar"];
const SILENCE_MS    = 5000;    // 5 segundos de espera si haces pausas
const MAX_NOTES     = 200;     
const OPERARIO_ID   = "OP-" + Math.floor(100 + Math.random() * 900);

// ════════════════════════════════════════════════════════════════
// ESTADO INTERNO DEL SISTEMA
// ════════════════════════════════════════════════════════════════
let phase          = "idle";      // "idle" | "listening" | "wake" | "recording" | "processing"
let recognition    = null;
let silenceTimer   = null;
let currentDictado = "";
let isRunning      = false;
let notes          = [];          

// Variables del Visualizador de Audio
let audioCtx       = null;
let analyser       = null;
let waveData       = null;
let animFrame      = null;
let mediaStream    = null;

// ════════════════════════════════════════════════════════════════
// ELEMENTOS DEL DOM (IDs validados con tu index.html)
// ════════════════════════════════════════════════════════════════
let ledIndicator, badgeEdge, badgeFog, badgeCloud, systemCard, statusOrb;
let statusTitle, statusSub, btnMic, micHint, waveCanvas, vizLabel;
let transcriptState, liveText, notesList, notesEmpty, notesCount;
let filterInput, filterCategory, btnClearAll, btnExport, toastContainer, operarioEl;

// Inicialización segura cuando el DOM esté listo
window.addEventListener("DOMContentLoaded", () => {
  // Enlazar elementos de la interfaz
  ledIndicator   = document.getElementById("ledIndicator") || document.createElement("div");
  badgeEdge      = document.getElementById("badgeEdge") || document.createElement("div");
  badgeFog       = document.getElementById("badgeFog") || document.createElement("div");
  badgeCloud     = document.getElementById("badgeCloud") || document.createElement("div");
  systemCard     = document.getElementById("systemCard") || document.createElement("div");
  statusOrb      = document.getElementById("statusOrb") || document.createElement("div");
  statusTitle    = document.getElementById("statusTitle") || document.createElement("div");
  statusSub      = document.getElementById("statusSub") || document.createElement("div");
  btnMic         = document.getElementById("btnMic") || document.createElement("button");
  micHint        = document.getElementById("micHint") || document.createElement("div");
  waveCanvas     = document.getElementById("waveCanvas") || document.createElement("canvas");
  vizLabel       = document.getElementById("vizLabel") || document.createElement("div");
  
  // Mapeo directo a tus IDs de la transcripción en vivo
  transcriptState= document.getElementById("transcriptState");
  liveText       = document.getElementById("liveText");
  
  notesList      = document.getElementById("notesList") || document.createElement("div");
  notesEmpty     = document.getElementById("notesEmpty") || document.createElement("div");
  notesCount     = document.getElementById("notesCount") || document.createElement("div");
  filterInput    = document.getElementById("filterInput") || document.createElement("input");
  filterCategory = document.getElementById("filterCategory") || document.createElement("select");
  btnClearAll    = document.getElementById("btnClearAll") || document.createElement("button");
  btnExport      = document.getElementById("btnExport") || document.getElementById("btnCancelAll") || document.createElement("button");
  toastContainer = document.getElementById("toastContainer") || document.body;
  operarioEl     = document.getElementById("operarioId") || document.createElement("span");

  // Configuración Inicial
  operarioEl.textContent = OPERARIO_ID;
  loadNotes();
  renderNotes();

  // Verificar soporte de la API del navegador
  if (!("SpeechRecognition" in window) && !("webkitSpeechRecognition" in window)) {
    showUnsupported();
    return;
  }

  btnMic.disabled = false;
  btnMic.addEventListener("click", toggleListening);
  btnClearAll.addEventListener("click", clearAllNotes);
  
  if (btnExport) btnExport.addEventListener("click", exportNotes);
  filterInput.addEventListener("input", renderNotes);
  filterCategory.addEventListener("change", renderNotes);
});

// ════════════════════════════════════════════════════════════════
// CONSTRUCTOR DEL MOTOR DE VOZ
// ════════════════════════════════════════════════════════════════
function buildRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const r  = new SR();

  r.lang            = "es-PE";    
  r.continuous      = true;
  r.interimResults  = true;
  r.maxAlternatives = 1;

  r.onresult  = onSpeechResult;
  r.onerror   = onSpeechError;
  r.onend     = onSpeechEnd;
  r.onstart   = () => setPhase("listening");

  return r;
}

async function toggleListening() {
  if (isRunning) {
    stopAll();
  } else {
    await startListening();
  }
}

async function startListening() {
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    startVisualizer(mediaStream);
  } catch(e) {
    toast("⚠️ Habilita los permisos de micrófono", "warn");
  }

  recognition = buildRecognition();
  recognition.start();
  isRunning = true;
  if(btnMic) btnMic.innerHTML = '<span class="mic-icon">🎙️</span><span class="mic-label">Escuchando</span>';
  setPhase("listening");
}

function stopAll() {
  isRunning = false;
  clearTimeout(silenceTimer);
  if (recognition) { recognition.abort(); recognition = null; }
  stopVisualizer();
  if (mediaStream) { mediaStream.getTracks().forEach(t => t.stop()); mediaStream = null; }
  setPhase("idle");
  currentDictado = "";
  if(btnMic) btnMic.innerHTML = '<span class="mic-icon">🎙️</span><span class="mic-label">Iniciar</span>';
  if(liveText) liveText.textContent = "Esperando activación por palabra clave…";
  if(liveText) liveText.classList.remove("active");
  if(transcriptState) transcriptState.textContent = "inactivo";
  if(transcriptState) transcriptState.classList.remove("active");
}

// ════════════════════════════════════════════════════════════════
// PROCESADOR CENTRAL DE AUDIO, COMANDOS Y LOGICA DIFUSA
// ════════════════════════════════════════════════════════════════
function onSpeechResult(event) {
  let interim   = "";
  let finalText = "";

  for (let i = event.resultIndex; i < event.results.length; i++) {
    const t = event.results[i][0].transcript;
    if (event.results[i].isFinal) {
      finalText += t + " ";
    } else {
      interim += t;
    }
  }

  const combined = (finalText + interim).trim();
  const lowerCombined = combined.toLowerCase();

  // 1. EVALUAR COMANDOS DE CANCELACIÓN (En cualquier fase activa)
  if (phase === "listening" || phase === "recording") {
    if (CANCEL_WORDS.some(word => lowerCombined.includes(word))) {
      toast("🚫 Reporte borrado y cancelado por voz.", "error");
      resetToListening();
      return;
    }
  }

  // ── FASE EDGE: Espera de palabra clave ──
  if (phase === "listening") {
    let wakeIndex = -1;
    let targetWakeWord = "";

    for (const word of WAKE_WORDS) {
      const idx = lowerCombined.indexOf(word);
      if (idx !== -1) {
        wakeIndex = idx;
        targetWakeWord = word;
        break;
      }
    }

    if (wakeIndex !== -1) {
      setPhase("wake");
      toast("🟢 Sistema Activado", "success");
      
      let remainder = combined.slice(wakeIndex + targetWakeWord.length).trim();
      currentDictado = remainder; 

      if(liveText) {
        liveText.textContent = remainder ? remainder : "🟢 Escuchando reporte...";
        liveText.classList.add("active");
      }
      if(transcriptState) {
        transcriptState.textContent = "escuchando nota";
        transcriptState.classList.add("active");
      }

      setTimeout(() => {
        setPhase("recording");
        resetSilenceTimer();
      }, 150); 
      return;
    }

    if(liveText) {
      liveText.textContent = combined.length > 40 ? "..." + combined.slice(-30) : (combined || "Escuchando en modo Edge…");
    }
    return;
  }

  // ── FASE FOG: Procesamiento de Dictado y Cierre ──
  if (phase === "recording") {
    let dictadoLimpio = combined;
    
    WAKE_WORDS.forEach(w => {
      const re = new RegExp(w, "gi");
      dictadoLimpio = dictadoLimpio.replace(re, "").trim();
    });

    // Validar si el usuario dictó comando de guardado rápido
    let ordenarGuardado = false;
    for (const word of CLOSE_WORDS) {
      if (dictadoLimpio.toLowerCase().includes(word)) {
        ordenarGuardado = true;
        const reClose = new RegExp(word, "gi");
        dictadoLimpio = dictadoLimpio.replace(reClose, "").trim();
        break;
      }
    }

    if (dictadoLimpio.length > 0) {
      if(liveText) liveText.textContent = dictadoLimpio;
      currentDictado = dictadoLimpio;
    }

    if (ordenarGuardado) {
      clearTimeout(silenceTimer);
      if (currentDictado.trim().length > 1) {
        saveNote(currentDictado.trim());
      } else {
        toast("⚠️ Transcripción vacía.", "warn");
        resetToListening();
      }
      return;
    }

    resetSilenceTimer();
  }
}

function resetSilenceTimer() {
  clearTimeout(silenceTimer);
  silenceTimer = setTimeout(() => {
    if (!liveText) return;
    const finalNoteText = liveText.textContent.trim();
    
    if (finalNoteText.length > 1 && 
        !finalNoteText.startsWith("🟢") && 
        !finalNoteText.startsWith("Escuchando") && 
        !finalNoteText.startsWith("⏳")) {
      saveNote(finalNoteText);
    } else {
      resetToListening();
    }
  }, SILENCE_MS);
}

// ════════════════════════════════════════════════════════════════
// CLASIFICACIÓN SEMÁNTICA INTELIGENTE (Fuzzy Logic)
// ════════════════════════════════════════════════════════════════
function classifyNote(text) {
  const lower = text.toLowerCase();
  
  const smartRules = [
    { 
      category: "daño", 
      patterns: ["dañ", "dan", "rot", "roc", "golp", "aver", "deter", "fall", "miedo", "mierdo", "rosa"] 
    },
    { 
      category: "entrega", 
      patterns: ["entreg", "recib", "envi", "paquet", "caj", "bult", "empaq"] 
    },
    { 
      category: "inventario", 
      patterns: ["invent", "stock", "cant", "unid", "cont", "falt", "sobr", "total"] 
    }
  ];

  for (const rule of smartRules) {
    if (rule.patterns.some(pattern => lower.includes(pattern))) {
      return rule.category;
    }
  }
  return "general";
}

// ════════════════════════════════════════════════════════════════
// ACCIONES DE PERSISTENCIA (Fase Cloud)
// ════════════════════════════════════════════════════════════════
function saveNote(text) {
  setPhase("processing");
  if(liveText) liveText.textContent = "⏳ Guardando en repositorio...";
  if(transcriptState) transcriptState.textContent = "guardando";

  setTimeout(() => {
    const category = classifyNote(text);
    const note = {
      id:        "N-" + Date.now(),
      text:      capitalizeFirst(text),
      category,
      operario:  OPERARIO_ID,
      timestamp: new Date().toISOString(),
      phase:     { edge: true, fog: true, cloud: true },
    };

    notes.unshift(note);
    if (notes.length > MAX_NOTES) notes = notes.slice(0, MAX_NOTES);
    persistNotes();
    renderNotes();

    toast("✅ Nota registrada de forma segura.", "success");
    resetToListening();
  }, 400);
}

function resetToListening() {
  currentDictado = "";
  clearTimeout(silenceTimer);
  if(liveText) {
    liveText.textContent = 'Di "Activar Notas" para registrar un reporte…';
    liveText.classList.remove("active");
  }
  if(transcriptState) {
    transcriptState.textContent = "en espera";
    transcriptState.classList.remove("active");
  }
  setPhase("listening");
}

function onSpeechError(event) {
  if (event.error === "no-speech" || event.error === "aborted") return;
  if (event.error === "not-allowed") {
    toast("🚫 Permiso de micrófono denegado.", "error");
    stopAll();
  }
}

function onSpeechEnd() {
  if (!isRunning) return;
  try {
    recognition = buildRecognition();
    recognition.start();
  } catch(e) {
    setTimeout(() => { if (isRunning) recognition.start(); }, 300);
  }
}

// ════════════════════════════════════════════════════════════════
// CONTROL DE ESTADOS DE LA INTERFAZ (CSS Dinámico)
// ════════════════════════════════════════════════════════════════
function setPhase(newPhase) {
  phase = newPhase;
  if (!systemCard) return;

  [systemCard, statusOrb, btnMic].forEach(el => {
    if(el) el.className = el.className.split(" ").filter(c =>
      !["idle","listening","wake","recording","processing"].includes(c)
    ).join(" ");
  });
  
  [badgeEdge, badgeFog, badgeCloud].forEach(b => {
    if(b) b.className = b.className.split(" ").filter(c => !c.startsWith("active-")).join(" ");
  });
  if(ledIndicator) ledIndicator.className = ledIndicator.className.split(" ").filter(c => c !== "wake" && c !== "record").join(" ");

  switch(newPhase) {
    case "idle":
      statusTitle.textContent = "Sistema en reposo";
      statusSub.textContent   = 'Haga clic en Iniciar para activar el entorno';
      vizLabel.textContent    = "— sin señal —";
      break;

    case "listening":
      systemCard.classList.add("listening");
      statusOrb.classList.add("listening");
      if(btnMic) {
        btnMic.classList.add("listening");
        btnMic.style.setProperty('--pulse-c', '59, 130, 246');
      }
      if(badgeEdge) badgeEdge.classList.add("active-edge");
      statusTitle.textContent = "🧠 EDGE — Escucha pasiva activa";
      statusSub.textContent   = 'Diga "Activar Notas"';
      vizLabel.textContent    = "analizando audio local…";
      break;

    case "wake":
      systemCard.classList.add("wake");
      statusOrb.classList.add("wake");
      if(ledIndicator) ledIndicator.classList.add("wake");
      statusTitle.textContent = "🟢 ¡Palabra clave detectada!";
      break;

    case "recording":
      systemCard.classList.add("recording");
      statusOrb.classList.add("recording");
      if(btnMic) {
        btnMic.classList.add("recording");
        btnMic.style.setProperty('--pulse-c', '245, 158, 11');
      }
      if(ledIndicator) ledIndicator.classList.add("record");
      if(badgeFog) badgeFog.classList.add("active-fog");
      statusTitle.textContent = "🌫️ FOG — Registrando Dictado";
      statusSub.textContent   = "Hable libremente.";
      vizLabel.textContent    = "capturando flujo de datos…";
      break;

    case "processing":
      systemCard.classList.add("processing");
      statusOrb.classList.add("processing");
      if(badgeCloud) badgeCloud.classList.add("active-cloud");
      statusTitle.textContent = "☁️ CLOUD — Transfiriendo reporte";
      break;
  }
}

// ════════════════════════════════════════════════════════════════
// VISUALIZADOR DE AUDIO HÍBRIDO
// ════════════════════════════════════════════════════════════════
function startVisualizer(stream) {
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 128;
    waveData = new Uint8Array(analyser.frequencyBinCount);

    const source = audioCtx.createMediaStreamSource(stream);
    source.connect(analyser);
    drawWave();
  } catch(e) { console.log("Visualizer error", e); }
}

function stopVisualizer() {
  cancelAnimationFrame(animFrame);
  if (audioCtx) { audioCtx.close(); audioCtx = null; }
  if(waveCanvas) {
    const ctx = waveCanvas.getContext("2d");
    ctx.clearRect(0, 0, waveCanvas.width, waveCanvas.height);
  }
}

function drawWave() {
  animFrame = requestAnimationFrame(drawWave);
  if (!analyser || !waveCanvas) return;

  analyser.getByteFrequencyData(waveData);
  const ctx  = waveCanvas.getContext("2d");
  const W    = waveCanvas.width;
  const H    = waveCanvas.height;
  ctx.clearRect(0, 0, W, H);

  const color = phase === "recording" ? "#f59e0b" : (phase === "wake" ? "#22c55e" : "#3b82f6");
  const barW  = W / waveData.length;

  waveData.forEach((val, i) => {
    const barH = (val / 255) * H;
    const x    = i * barW;
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, H - barH, barW - 2, barH);
  });
}

// ════════════════════════════════════════════════════════════════
// GESTIÓN DE NOTAS (CRUD Y RENDER)
// ════════════════════════════════════════════════════════════════
function renderNotes() {
  if (!notesList) return;
  const query   = filterInput ? filterInput.value.toLowerCase().trim() : "";
  const catFilt = filterCategory ? filterCategory.value : "";

  let filtered = notes.filter(n => {
    const matchText = !query    || n.text.toLowerCase().includes(query);
    const matchCat  = !catFilt  || n.category === catFilt;
    return matchText && matchCat;
  });

  if(notesCount) notesCount.textContent = notes.length + " nota" + (notes.length !== 1 ? "s" : "");

  if (filtered.length === 0) {
    notesList.innerHTML = "";
    if(notesEmpty) {
      notesList.appendChild(notesEmpty);
      notesEmpty.style.display = "";
    }
    return;
  }

  if(notesEmpty) notesEmpty.style.display = "none";
  notesList.innerHTML = "";
  filtered.forEach(note => notesList.appendChild(buildNoteCard(note)));
}

function buildNoteCard(note) {
  const color = note.category === "daño" ? "#ef4444" : (note.category === "entrega" ? "#22c55e" : (note.category === "inventario" ? "#3b82f6" : "#8b5cf6"));
  const d     = new Date(note.timestamp);
  const dateStr = d.toLocaleDateString("es-PE", { day:"2-digit", month:"short", year:"numeric" });
  const timeStr = d.toLocaleTimeString("es-PE", { hour:"2-digit", minute:"2-digit" });
  const catEmojis = { daño:"⚠️", entrega:"📦", inventario:"📊", general:"📝" };

  const card = document.createElement("div");
  card.className = "note-card";
  card.style.setProperty("--note-accent", color);

  card.innerHTML = `
    <div class="note-top">
      <span class="note-category" style="color: ${color}">${catEmojis[note.category] || "📝"} ${note.category.toUpperCase()}</span>
      <span class="note-time">${dateStr} · ${timeStr}</span>
      <button class="note-delete" title="Eliminar nota" onclick="deleteNote('${note.id}')">✕</button>
    </div>
    <p class="note-text">${escapeHtml(note.text)}</p>
    <div class="note-footer">
      <span class="note-id">🪪 ${note.operario}</span>
    </div>
  `;
  return card;
}

window.deleteNote = function(id) {
  notes = notes.filter(n => n.id !== id);
  persistNotes();
  renderNotes();
  toast("🗑️ Nota eliminada.", "info");
};

function clearAllNotes() {
  if (notes.length === 0) return;
  if (!confirm("¿Borrar todas las notas?")) return;
  notes = [];
  persistNotes();
  renderNotes();
  toast("🗑️ Todo limpio.", "info");
}

function exportNotes() {
  if (notes.length === 0) return;
  const data = JSON.stringify({ notes }, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = "notas-inventario.json";
  a.click();
}

function persistNotes() {
  localStorage.setItem("voiceNotes", JSON.stringify(notes));
}
function loadNotes() {
  const raw = localStorage.getItem("voiceNotes");
  notes = raw ? JSON.parse(raw) : [];
}

function toast(msg, type = "info") {
  if(!toastContainer) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  el.style.padding = "10px";
  el.style.background = "#222";
  el.style.color = "#fff";
  el.style.marginTop = "5px";
  el.style.borderRadius = "4px";
  el.style.borderLeft = `4px solid ${type === "success" ? "#22c55e" : (type === "error" ? "#ef4444" : "#f59e0b")}`;
  toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function capitalizeFirst(str) { return str.charAt(0).toUpperCase() + str.slice(1); }
function escapeHtml(str) { return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
function showUnsupported() { if(micHint) micHint.textContent = "Navegador no compatible."; }