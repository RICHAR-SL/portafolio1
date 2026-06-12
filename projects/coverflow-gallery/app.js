/**
 * app.js — Carrusel Coveflow con Gestos Espaciales
 * TensorFlow.js + MoveNet Lightning
 *
 * Flujo:
 *  1. Forzar backend WebGL
 *  2. Abrir webcam 320×240
 *  3. Cargar MoveNet Lightning
 *  4. Bucle: dibujar cámara @ 60 FPS, detectar poses 1 de cada 3 frames
 *  5. Extraer nariz, muñeca izquierda, muñeca derecha
 *  6. Evaluar gesto con cooldown de 600 ms
 *  7. Actualizar carrusel
 */

"use strict";

// ── Constantes ──────────────────────────────────────────────────
const TOTAL_CARDS      = 5;
const SKIP_FRAMES      = 3;     // analizar 1 de cada N frames
const COOLDOWN_MS      = 600;   // ms de bloqueo entre gestos
const OFFSET_THRESHOLD = 0.12;  // fracción del ancho para activar gesto
                                 // (relativo a coordenadas normalizadas 0-1)

// Índices MoveNet de keypoints relevantes
const KP = { NOSE: 0, LEFT_WRIST: 9, RIGHT_WRIST: 10 };

// ── Estado global ───────────────────────────────────────────────
let detector       = null;
let currentIndex   = 2;   // empieza en la tarjeta central (índice 2)
let frameCount     = 0;
let lastGestureAt  = 0;
let cooldown       = false;

// ── DOM ─────────────────────────────────────────────────────────
const video       = document.getElementById("webcam");
const canvas      = document.getElementById("overlay");
const ctx         = canvas.getContext("2d");
const statusDot   = document.getElementById("statusDot");
const statusLabel = document.getElementById("statusLabel");
const badge       = document.getElementById("gestureBadge");
const dotsEl      = document.getElementById("dots");

// ── Bootstrap ───────────────────────────────────────────────────
(async () => {
  setStatus("Forzando GPU (WebGL)…");

  // 1. Forzar WebGL estrictamente
  try {
    await tf.setBackend("webgl");
    await tf.ready();
  } catch (e) {
    setStatus("WebGL no disponible, usando CPU", true);
    await tf.setBackend("cpu");
    await tf.ready();
  }

  // 2. Abrir cámara
  setStatus("Solicitando acceso a la cámara…");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 320, height: 240, facingMode: "user" },
      audio: false,
    });
    video.srcObject = stream;
    await new Promise(r => video.onloadedmetadata = r);
    canvas.width  = video.videoWidth;
    canvas.height = video.videoHeight;
  } catch (e) {
    setStatus("Sin acceso a cámara: " + e.message, true);
    return;
  }

  // 3. Cargar MoveNet Lightning
  setStatus("Cargando MoveNet Lightning…");
  try {
    detector = await poseDetection.createDetector(
      poseDetection.SupportedModels.MoveNet,
      { modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING }
    );
  } catch (e) {
    setStatus("Error al cargar el modelo: " + e.message, true);
    return;
  }

  setStatus("Listo · Mueve tu mano", false, true);

  // 4. Iniciar bucle
  requestAnimationFrame(loop);
})();

// ── Bucle de renderizado ─────────────────────────────────────────
async function loop() {
  requestAnimationFrame(loop);

  // Dibujar cámara en canvas (60 FPS)
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // La cámara ya se renderiza en el <video>; solo dibujamos keypoints
  frameCount++;

  // Skip-frame: analizar 1 de cada SKIP_FRAMES
  if (frameCount % SKIP_FRAMES !== 0) return;
  if (!detector) return;

  let poses;
  try {
    poses = await detector.estimatePoses(video, { flipHorizontal: false });
  } catch { return; }

  if (!poses.length) return;

  const keypoints = poses[0].keypoints;
  drawKeypoints(keypoints);
  evaluateGesture(keypoints);
}

// ── Dibujar esqueleto simplificado ───────────────────────────────
function drawKeypoints(kps) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const relevant = [KP.NOSE, KP.LEFT_WRIST, KP.RIGHT_WRIST];

  relevant.forEach(idx => {
    const kp = kps[idx];
    if (!kp || kp.score < 0.3) return;

    // En overlay el canvas YA está con scaleX(-1) via CSS, pero las
    // coordenadas de MoveNet vienen del frame original, así que
    // dibujamos en coordenadas originales (el CSS invierte visualmente).
    const x = kp.x * (canvas.width  / video.videoWidth);
    const y = kp.y * (canvas.height / video.videoHeight);

    ctx.beginPath();
    ctx.arc(x, y, idx === KP.NOSE ? 5 : 8, 0, Math.PI * 2);
    ctx.fillStyle   = idx === KP.NOSE ? "#f0c060" : "#6c63ff";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur  = 14;
    ctx.fill();
    ctx.shadowBlur  = 0;
  });

  // Líneas muñeca-nariz (orientación de gesto)
  const nose = kps[KP.NOSE];
  [KP.LEFT_WRIST, KP.RIGHT_WRIST].forEach(idx => {
    const wrist = kps[idx];
    if (!nose || !wrist || nose.score < 0.3 || wrist.score < 0.3) return;

    const nx = nose.x  * (canvas.width  / video.videoWidth);
    const ny = nose.y  * (canvas.height / video.videoHeight);
    const wx = wrist.x * (canvas.width  / video.videoWidth);
    const wy = wrist.y * (canvas.height / video.videoHeight);

    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(wx, wy);
    ctx.strokeStyle = "rgba(108,99,255,0.4)";
    ctx.lineWidth   = 2;
    ctx.stroke();
  });
}

// ── Evaluar gesto ────────────────────────────────────────────────
function evaluateGesture(kps) {
  if (cooldown) return;

  const nose  = kps[KP.NOSE];
  const lWrist = kps[KP.LEFT_WRIST];
  const rWrist = kps[KP.RIGHT_WRIST];

  const minScore = 0.3;
  if (!nose || nose.score < minScore) return;

  // Coordenadas normalizadas (0-1) respecto al ancho del frame
  const W = video.videoWidth;
  const noseNorm = nose.x / W;

  // ── Gesto: mano derecha física → muñeca derecha se va al extremo
  //    izquierdo del frame (valor X pequeño) → en espejo = derecha visual
  //    → deslizar carrusel a la IZQUIERDA (índice +1)
  if (rWrist && rWrist.score >= minScore) {
    const rNorm = rWrist.x / W;
    if (noseNorm - rNorm > OFFSET_THRESHOLD) {
      triggerSlide("IZQUIERDA →", 1);
      return;
    }
  }

  // ── Gesto: mano izquierda física → muñeca izquierda se va al extremo
  //    derecho del frame (valor X grande) → en espejo = izquierda visual
  //    → deslizar carrusel a la DERECHA (índice -1)
  if (lWrist && lWrist.score >= minScore) {
    const lNorm = lWrist.x / W;
    if (lNorm - noseNorm > OFFSET_THRESHOLD) {
      triggerSlide("← DERECHA", -1);
      return;
    }
  }
}

// ── Ejecutar cambio de slide ──────────────────────────────────────
function triggerSlide(label, direction) {
  const next = currentIndex + direction;
  if (next < 0 || next >= TOTAL_CARDS) return;

  currentIndex = next;
  updateCarousel();
  showBadge(label);
  startCooldown();
}

// ── Actualizar clases del carrusel ───────────────────────────────
function updateCarousel() {
  const cards = document.querySelectorAll(".card");
  cards.forEach((card, i) => {
    card.classList.toggle("central", i === currentIndex);
  });

  // Actualizar dots
  const dots = dotsEl.querySelectorAll(".dot");
  dots.forEach((dot, i) => {
    dot.classList.toggle("active", i === currentIndex);
  });
}

// ── Cooldown ─────────────────────────────────────────────────────
function startCooldown() {
  cooldown = true;
  lastGestureAt = performance.now();
  setTimeout(() => { cooldown = false; }, COOLDOWN_MS);
}

// ── Badge de gesto ───────────────────────────────────────────────
let badgeTimer = null;
function showBadge(text) {
  badge.textContent = text;
  badge.classList.add("visible");
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => badge.classList.remove("visible"), 900);
}

// ── Helpers de UI ────────────────────────────────────────────────
function setStatus(msg, isError = false, isReady = false) {
  statusLabel.textContent = msg;
  statusDot.className = "status-dot" + (isError ? " error" : isReady ? " active" : "");
}
