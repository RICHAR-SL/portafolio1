/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║          ARPA LÁSER v3  —  app.js                          ║
 * ║  MediaPipe Hands  +  Tone.js 14                            ║
 * ╠══════════════════════════════════════════════════════════════╣
 * ║  MÉTODO DE DETECCIÓN: Velocidad de punta del dedo          ║
 * ║  Cada dedo dispara su nota cuando su punta baja RÁPIDO.    ║
 * ║  Imita pulsar una cuerda: golpe breve, 5 dedos             ║
 * ║  completamente independientes, sin falsos positivos.       ║
 * ║                                                            ║
 * ║  Mano derecha física  → NOTAS  (5 dedos, 5 notas)         ║
 * ║  Mano izquierda física → VOLUMEN (pinza Y)                 ║
 * ║                                                            ║
 * ║  MediaPipe espeja: "Left"=derecha física, "Right"=izquierda║
 * ╚══════════════════════════════════════════════════════════════╝
 */

"use strict";

// ════════════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ════════════════════════════════════════════════════════════════

const STRINGS = [
  { note:"C4", label:"Do",  finger:"👍", name:"Pulgar",  color:"#ff2d6e" },
  { note:"D4", label:"Re",  finger:"☝️", name:"Índice",  color:"#ff8c00" },
  { note:"E4", label:"Mi",  finger:"🖕", name:"Medio",   color:"#ffe600" },
  { note:"F5", label:"Fa",  finger:"💍", name:"Anular",  color:"#00e5a0" },
  { note:"G5", label:"Sol", finger:"🤙", name:"Meñique", color:"#00aaff" },
];

// Keypoint index de la PUNTA de cada dedo en MediaPipe
const TIP_IDX = [4, 8, 12, 16, 20];

// Keypoint index del KNUCKLE (MCP) de cada dedo — para detectar si está extendido
const MCP_IDX = [1, 5, 9, 13, 17];

// Umbral de velocidad vertical (coords normalizadas/frame) para disparar
// Más alto = menos sensible. Rango recomendado: 0.015–0.030
const VEL_UMBRAL = [0.022, 0.018, 0.018, 0.020, 0.020];

// Factor EMA para suavizar posición y velocidad (0=sin suavizado, 1=congelado)
const EMA_ALPHA = 0.50;

// Cooldown individual por dedo (ms)
const COOLDOWN_DEDO = 130;

// Cooldown global mínimo entre notas (ms) — permite acordes pero evita aluvión
const COOLDOWN_GLOBAL = 35;

// Umbral de pinza (coords normalizadas)
const PINCH_THR = 0.085;

// ════════════════════════════════════════════════════════════════
// DOM
// ════════════════════════════════════════════════════════════════
const video      = document.getElementById("webcam");
const overlayEl  = document.getElementById("overlay");
const ctx        = overlayEl.getContext("2d");
const harpStage  = document.getElementById("harpStage");
const statusMsg  = document.getElementById("statusMsg");
const btnStart   = document.getElementById("btnStart");
const volFill    = document.getElementById("volFill");
const volThumb   = document.getElementById("volThumb");
const volPct     = document.getElementById("volPct");
const pinchBadge = document.getElementById("pinchBadge");

// ════════════════════════════════════════════════════════════════
// ESTADO
// ════════════════════════════════════════════════════════════════
let synth        = null;
let delayFX      = null;
let reverb       = null;
let audioStarted = false;
let currentVolDb = -10;
let lastGlobalFire = 0;

// Estado individual por dedo
const dedos = Array.from({ length: 5 }, () => ({
  smoothX:   null,   // posición suavizada X
  smoothY:   null,   // posición suavizada Y
  prevY:     null,   // Y del frame anterior (para calcular dy)
  velY:      0,      // velocidad vertical suavizada
  lastFire:  0,      // timestamp último disparo
  armed:     true,   // false mientras el dedo sigue "abajo" (evita re-disparo)
}));

// ════════════════════════════════════════════════════════════════
// CONSTRUIR CUERDAS DEL ARPA
// ════════════════════════════════════════════════════════════════
function buildStrings() {
  STRINGS.forEach((s, i) => {
    const col = document.createElement("article");
    col.className = "string-col";
    col.id        = "string-" + i;
    col.style.setProperty("--beam-color", s.color);

    const beam   = document.createElement("div");
    beam.className = "string-beam";

    const finger = document.createElement("span");
    finger.className   = "string-finger";
    finger.textContent = s.finger;

    const label  = document.createElement("span");
    label.className   = "string-note";
    label.textContent = s.label;

    col.appendChild(beam);
    col.appendChild(finger);
    col.appendChild(label);
    harpStage.appendChild(col);
  });
}

// ════════════════════════════════════════════════════════════════
// AUDIO  PolySynth → FeedbackDelay → Reverb → Destination
// ════════════════════════════════════════════════════════════════
async function initAudio() {
  await Tone.start();

  reverb = new Tone.Reverb({ decay: 3.5, wet: 0.38 }).toDestination();
  await reverb.ready;

  delayFX = new Tone.FeedbackDelay({
    delayTime: "8n",
    feedback:  0.18,
    wet:       0.14,
  }).connect(reverb);

  synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "triangle" },
    envelope: { attack: 0.004, decay: 0.22, sustain: 0.08, release: 1.4 },
  }).connect(delayFX);

  synth.maxPolyphony = 10;
  synth.volume.value = currentVolDb;
  audioStarted = true;
}

// ════════════════════════════════════════════════════════════════
// DISPARO DE NOTA
// ════════════════════════════════════════════════════════════════
function fireNote(i, vel) {
  if (!audioStarted || !synth) return;

  const now = performance.now();
  if (now - dedos[i].lastFire  < COOLDOWN_DEDO)   return;
  if (now - lastGlobalFire     < COOLDOWN_GLOBAL)  return;

  dedos[i].lastFire = now;
  lastGlobalFire    = now;

  // Velocidad → dinámica MIDI (0.4 a 1.0)
  const velocity = Math.min(1.0, 0.4 + vel * 18);

  synth.triggerAttackRelease(STRINGS[i].note, "8n", Tone.now(), velocity);
  activateStringVisual(i);
  spawnParticle(i);

  statusMsg.innerHTML =
    "🎵 " + STRINGS[i].finger +
    " <strong>" + STRINGS[i].name + "</strong>" +
    " → <span style=\"color:" + STRINGS[i].color + "\">" + STRINGS[i].label + "</span>" +
    " <small style=\"color:#666\">vel " + velocity.toFixed(2) + "</small>";
}

// ════════════════════════════════════════════════════════════════
// EFECTOS VISUALES
// ════════════════════════════════════════════════════════════════
function activateStringVisual(i) {
  const col = document.getElementById("string-" + i);
  if (!col) return;
  col.classList.remove("hover-active");
  col.classList.add("active");

  const rip = document.createElement("div");
  rip.className = "string-ripple";
  rip.style.cssText =
    "width:40px;height:40px;left:calc(50% - 20px);top:38%;background:" + STRINGS[i].color + ";";
  col.appendChild(rip);
  setTimeout(function() { rip.remove(); }, 500);

  clearTimeout(col._offTimer);
  col._offTimer = setTimeout(function() { col.classList.remove("active"); }, 260);
}

function spawnParticle(i) {
  const col = document.getElementById("string-" + i);
  if (!col) return;
  var rect  = col.getBoundingClientRect();
  var emojis = ["🎵","🎶","✨","⚡","🌟","💫","🎼"];
  var p      = document.createElement("span");
  p.className   = "note-particle";
  p.textContent = emojis[Math.floor(Math.random() * emojis.length)];
  p.style.left  = (rect.left + rect.width / 2 - 12) + "px";
  p.style.top   = (rect.top  + rect.height / 2)     + "px";
  document.body.appendChild(p);
  setTimeout(function() { p.remove(); }, 900);
}

function updateHovers(mask) {
  for (var i = 0; i < 5; i++) {
    var col = document.getElementById("string-" + i);
    if (col) col.classList.toggle("hover-active", mask[i]);
  }
}

function clearAllHover() {
  for (var i = 0; i < 5; i++) {
    var col = document.getElementById("string-" + i);
    if (col) col.classList.remove("hover-active");
  }
}

// ════════════════════════════════════════════════════════════════
// VOLUMEN — mano izquierda con pinza
// ════════════════════════════════════════════════════════════════
function setVolume(normY) {
  var vol01  = 1 - Math.min(1, Math.max(0, normY));
  currentVolDb = -40 + vol01 * 40;
  if (audioStarted && synth) synth.volume.rampTo(currentVolDb, 0.06);
  var pct = vol01 * 100;
  volFill.style.height  = pct + "%";
  volThumb.style.bottom = pct + "%";
  volPct.textContent    = Math.round(pct) + "%";
}

// ════════════════════════════════════════════════════════════════
// DIBUJAR ESQUELETO EN CANVAS
// ════════════════════════════════════════════════════════════════
var CONEXIONES = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [0,9],[9,10],[10,11],[11,12],
  [0,13],[13,14],[14,15],[15,16],
  [0,17],[17,18],[18,19],[19,20],
  [5,9],[9,13],[13,17]
];

function drawSkeleton(lms, color) {
  var W = overlayEl.width, H = overlayEl.height;
  ctx.strokeStyle = color + "44";
  ctx.lineWidth   = 1.5;
  CONEXIONES.forEach(function(pair) {
    var a = lms[pair[0]], b = lms[pair[1]];
    ctx.beginPath();
    ctx.moveTo((1 - a.x) * W, a.y * H);
    ctx.lineTo((1 - b.x) * W, b.y * H);
    ctx.stroke();
  });
  // Articulaciones pequeñas (no tips — se dibujan aparte con color del dedo)
  var tips = [4,8,12,16,20];
  lms.forEach(function(lm, idx) {
    if (tips.indexOf(idx) !== -1) return;
    ctx.beginPath();
    ctx.arc((1 - lm.x) * W, lm.y * H, 3, 0, Math.PI * 2);
    ctx.fillStyle   = color + "bb";
    ctx.shadowColor = color;
    ctx.shadowBlur  = 5;
    ctx.fill();
    ctx.shadowBlur  = 0;
  });
}

// ════════════════════════════════════════════════════════════════
// PROCESAR MANO DE NOTAS — DETECCIÓN POR VELOCIDAD
// ════════════════════════════════════════════════════════════════
function processNotesHand(lms) {
  drawSkeleton(lms, "#00aaff");

  var W = overlayEl.width, H = overlayEl.height;
  var hoverMask = [false, false, false, false, false];

  TIP_IDX.forEach(function(tipIdx, i) {
    var tip = lms[tipIdx];
    var mcp = lms[MCP_IDX[i]];
    var d   = dedos[i];

    // ── Inicializar la primera vez ──────────────────────────────
    if (d.smoothX === null) {
      d.smoothX = tip.x;
      d.smoothY = tip.y;
      d.prevY   = tip.y;
      return;
    }

    // ── Suavizado EMA de posición ───────────────────────────────
    d.smoothX = EMA_ALPHA * tip.x + (1 - EMA_ALPHA) * d.smoothX;
    d.smoothY = EMA_ALPHA * tip.y + (1 - EMA_ALPHA) * d.smoothY;

    // ── Velocidad vertical suavizada ────────────────────────────
    var rawDY = d.smoothY - d.prevY;   // positivo = movimiento hacia abajo
    d.velY    = EMA_ALPHA * rawDY + (1 - EMA_ALPHA) * d.velY;
    d.prevY   = d.smoothY;

    // ── Hover: dedo extendido (punta por encima del knuckle) ────
    var extendido = d.smoothY < mcp.y + 0.06;
    hoverMask[i]  = extendido;

    // ── Dibujar punta con color del dedo ────────────────────────
    var px = (1 - d.smoothX) * W;
    var py = d.smoothY * H;

    ctx.beginPath();
    ctx.arc(px, py, 8, 0, Math.PI * 2);
    ctx.fillStyle   = STRINGS[i].color;
    ctx.shadowColor = STRINGS[i].color;
    ctx.shadowBlur  = 20;
    ctx.fill();
    ctx.shadowBlur  = 0;

    // Barra de velocidad (mini indicador lateral)
    var ratio  = Math.min(1, Math.abs(d.velY) / VEL_UMBRAL[i]);
    var barH   = ratio * 28;
    var barCol = ratio > 0.85 ? "#fff" : STRINGS[i].color + "99";
    ctx.fillStyle = barCol;
    ctx.fillRect(px + 11, py - barH / 2, 4, barH);

    // ── DETECCIÓN DE DISPARO ────────────────────────────────────
    // Condición: velocidad hacia abajo supera umbral Y el dedo estaba armado
    var rapidoAbajo = d.velY > VEL_UMBRAL[i];

    if (rapidoAbajo && d.armed) {
      fireNote(i, d.velY);
      d.armed = false;   // desarmar hasta que el dedo frene
    }

    // Re-armar cuando la velocidad baja al 40% del umbral
    if (d.velY < VEL_UMBRAL[i] * 0.4) {
      d.armed = true;
    }
  });

  updateHovers(hoverMask);
}

// ════════════════════════════════════════════════════════════════
// PROCESAR MANO DE VOLUMEN — PINZA IZQUIERDA
// ════════════════════════════════════════════════════════════════
function processVolumeHand(lms) {
  drawSkeleton(lms, "#ff2d6e");

  var thumb  = lms[4];
  var index8 = lms[8];
  var wrist  = lms[0];
  var W = overlayEl.width, H = overlayEl.height;

  var pinchDist = Math.hypot(thumb.x - index8.x, thumb.y - index8.y);
  var pinching  = pinchDist < PINCH_THR;
  pinchBadge.classList.toggle("visible", pinching);

  if (pinching) {
    setVolume((wrist.y + index8.y) / 2);
  }

  // Línea pulgar→índice
  ctx.beginPath();
  ctx.moveTo((1 - thumb.x)  * W, thumb.y  * H);
  ctx.lineTo((1 - index8.x) * W, index8.y * H);
  ctx.strokeStyle = pinching ? "#ffe600" : "rgba(255,255,255,.2)";
  ctx.lineWidth   = pinching ? 3 : 1.5;
  ctx.shadowColor = "#ffe600";
  ctx.shadowBlur  = pinching ? 16 : 0;
  ctx.stroke();
  ctx.shadowBlur  = 0;

  // Círculo de distancia (guía visual cuando no hace pinza)
  if (!pinching) {
    var mx = ((1 - thumb.x) + (1 - index8.x)) / 2 * W;
    var my = (thumb.y + index8.y) / 2 * H;
    ctx.beginPath();
    ctx.arc(mx, my, Math.min(22, pinchDist * 200), 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,230,0,.25)";
    ctx.lineWidth   = 1.5;
    ctx.stroke();
  }
}

// ════════════════════════════════════════════════════════════════
// CALLBACK PRINCIPAL DE MEDIAPIPE
// ════════════════════════════════════════════════════════════════
function onResults(results) {
  var W = video.videoWidth  || 640;
  var H = video.videoHeight || 480;
  if (overlayEl.width !== W || overlayEl.height !== H) {
    overlayEl.width  = W;
    overlayEl.height = H;
  }
  ctx.clearRect(0, 0, W, H);

  if (!results.multiHandLandmarks || !results.multiHandLandmarks.length) {
    statusMsg.textContent = "🖐️ Coloca tus manos dentro del encuadre para tocar";
    pinchBadge.classList.remove("visible");
    clearAllHover();
    return;
  }

  var notesHand  = null;
  var volumeHand = null;

  results.multiHandLandmarks.forEach(function(lms, i) {
    var label = results.multiHandedness[i].label;
    if (label === "Left")  notesHand  = lms;   // derecha física → notas
    if (label === "Right") volumeHand = lms;   // izquierda física → volumen
  });

  // Si solo hay una mano, asumirla como mano de notas
  if (!notesHand && !volumeHand && results.multiHandLandmarks.length === 1) {
    notesHand = results.multiHandLandmarks[0];
  }

  if (notesHand)  processNotesHand(notesHand);
  if (volumeHand) processVolumeHand(volumeHand);
}

// ════════════════════════════════════════════════════════════════
// INICIALIZAR MEDIAPIPE HANDS
// ════════════════════════════════════════════════════════════════
async function initMediaPipe() {
  var hands = new Hands({
    locateFile: function(f) {
      return "https://cdn.jsdelivr.net/npm/@mediapipe/hands/" + f;
    }
  });

  hands.setOptions({
    maxNumHands:             2,
    modelComplexity:         1,      // 1 = más preciso
    minDetectionConfidence:  0.85,
    minTrackingConfidence:   0.85,
  });

  hands.onResults(onResults);

  var camera = new Camera(video, {
    onFrame: async function() { await hands.send({ image: video }); },
    width:  640,
    height: 480,
  });

  await camera.start();
}

// ════════════════════════════════════════════════════════════════
// BOTÓN INICIAR
// ════════════════════════════════════════════════════════════════
btnStart.addEventListener("click", async function() {
  btnStart.disabled    = true;
  btnStart.textContent = "⏳ Cargando…";
  statusMsg.textContent = "Iniciando audio y cámara…";

  try {
    await initAudio();
    await initMediaPipe();
    btnStart.textContent = "✅ Activo";
    statusMsg.innerHTML  =
      "🖐️ Golpea un dedo hacia abajo para tocar · " +
      "<span style='color:#888;font-size:.85em'>Mano izq = pinza para volumen</span>";
  } catch(e) {
    btnStart.disabled    = false;
    btnStart.textContent = "▶ INICIAR";
    statusMsg.textContent = "Error: " + e.message;
    console.error(e);
  }
});

// ════════════════════════════════════════════════════════════════
// BOOT
// ════════════════════════════════════════════════════════════════
buildStrings();
