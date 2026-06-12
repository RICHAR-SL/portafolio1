/**
 * game.js - Motor Virtual Pop Bubbles AR (Precisión Absoluta Inversa)
 * Se corrigió el problema de falso extremo unificando el renderizado matemático espejo en X.
 */

"use strict";

const CANVAS_WIDTH  = 800;
const CANVAS_HEIGHT = 600;

let hands           = null;
let camera          = null;
let isPlaying       = false;

// Estado del Game Loop
let score           = 0;
let lives           = 3;
let bubbles         = [];
let spawnTimer      = 0;

// Registro de estados de la pinza
let isPinching      = false;
let pinchX          = 0;
let pinchY          = 0;

// Enlaces DOM
const videoElement  = document.getElementById("webcam");
const canvasElement = document.getElementById("gameCanvas");
const ctx           = canvasElement.getContext("2d");
const btnStart      = document.getElementById("btnStart");
const scoreDisplay  = document.getElementById("scoreDisplay");
const livesDisplay  = document.getElementById("livesDisplay");

// Mapeo estructural de conexiones de la mano de MediaPipe
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       
  [0, 5], [5, 6], [6, 7], [7, 8],       
  [5, 9], [9, 10], [10, 11], [11, 12],  
  [9, 13], [13, 14], [14, 15], [15, 16], 
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20] 
];

window.addEventListener("DOMContentLoaded", () => {
  btnStart.disabled = true;

  hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.55, 
    minTrackingConfidence: 0.55
  });

  hands.onResults(onHandResults);

  camera = new Camera(videoElement, {
    onFrame: async () => {
      await hands.send({ image: videoElement });
    },
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT
  });

  btnStart.disabled = false;
  btnStart.textContent = "🎮 Iniciar Partida";
  btnStart.addEventListener("click", startGame);
});

function startGame() {
  score = 0;
  lives = 3;
  bubbles = [];
  isPlaying = true;
  scoreDisplay.textContent = score;
  livesDisplay.textContent = "❤️❤️❤️";
  btnStart.style.display = "none"; 

  camera.start().catch(err => alert("Cámara no disponible: " + err));
}

function gameOver() {
  isPlaying = false;
  btnStart.style.display = "block";
  btnStart.disabled = false;
  btnStart.textContent = "🔄 Reintentar de Nuevo";
  alert(`Game Over 💀\nLograste salvar ${score} burbujas.`);
}

// ════════════════════════════════════════════════════════════════
// RENDERIZADO CON ESPEJO INTEGRADO POR SOFTWARE
// ════════════════════════════════════════════════════════════════
function onHandResults(results) {
  ctx.save();
  
  // Limpieza y fondo oscuro estático
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.fillStyle = "#0c0c0e";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  let alguienEstaHaciendoPinza = false;
  let currentPinchX = 0;
  let currentPinchY = 0;

  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    for (const landmarks of results.multiHandLandmarks) {
      
      // SOLUCIÓN AL EXTREMO OPUESTO: Multiplicamos la coordenada X reflejada directamente aquí
      // Función auxiliar para obtener la X invertida de forma nativa
      const getMirrorX = (pt) => (1.0 - pt.x) * CANVAS_WIDTH;
      const getY = (pt) => pt.y * CANVAS_HEIGHT;

      // 1. DIBUJAR LAS LÍNEAS DEL ESQUELETO DIRECTAMENTE CON LA CORRECCIÓN ESPEJO
      ctx.strokeStyle = "#00f0ff"; 
      ctx.lineWidth = 4;
      HAND_CONNECTIONS.forEach(([startIdx, endIdx]) => {
        const startPt = landmarks[startIdx];
        const endPt = landmarks[endIdx];
        
        ctx.beginPath();
        ctx.moveTo(getMirrorX(startPt), getY(startPt));
        ctx.lineTo(getMirrorX(endPt), getY(endPt));
        ctx.stroke();
      });

      // 2. DIBUJAR LOS NODOS CORREGIDOS
      landmarks.forEach((pt) => {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(getMirrorX(pt), getY(pt), 5, 0, 2 * Math.PI);
        ctx.fill();
      });

      // 3. SEGUIMIENTO DE LAS COORDENADAS CORREGIDAS PARA EL GESTO
      const thumbX = getMirrorX(landmarks[4]);
      const thumbY = getY(landmarks[4]);
      const indexX = getMirrorX(landmarks[8]);
      const indexY = getY(landmarks[8]);

      // Distancia entre ambos controladores dactilares
      const distance = Math.sqrt(Math.pow(thumbX - indexX, 2) + Math.pow(thumbY - indexY, 2));

      // Umbral estable de pinza (Gesto cerrado)
      if (distance < 32) {
        alguienEstaHaciendoPinza = true;
        currentPinchX = indexX;
        currentPinchY = indexY;

        // Círculo indicador de pulsación espacial
        ctx.strokeStyle = "#ff073a";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(indexX, indexY, 22, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
  }

  // Antorcha de paso único de la máquina de estados
  if (alguienEstaHaciendoPinza) {
    if (!isPinching) {
      isPinching = true;
      pinchX = currentPinchX;
      pinchY = currentPinchY;
      
      if (isPlaying) {
        checkBubblePop(pinchX, pinchY);
      }
    }
  } else {
    isPinching = false;
  }

  // Procesar físicas y dibujo de las esferas de juego
  if (isPlaying) {
    updateAndDrawBubbles();
  }
  ctx.restore();
}

// ════════════════════════════════════════════════════════════════
// MODELADO DE BURBUJAS AMPLIADAS
// ════════════════════════════════════════════════════════════════
function spawnBubble() {
  const r = Math.random();
  let type = "normal";
  let color = "#00f0ff"; 
  let speed = 2.2 + Math.random() * 1.8;
  let hitsNeeded = 1;
  let radius = 35; // Incrementado sustancialmente para una jugabilidad fluida

  if (r > 0.75) {
    type = "blindada";
    color = "#39ff14"; 
    speed = 1.6 + Math.random() * 1.2;
    hitsNeeded = 2;
    radius = 38; // Las blindadas son ligeramente más robustas
  } else if (r > 0.55) {
    type = "veloz";
    color = "#ff073a"; 
    speed = 5.0 + Math.random() * 2.0; 
    hitsNeeded = 1;
    radius = 34;
  }

  bubbles.push({
    x: 50 + Math.random() * (CANVAS_WIDTH - 100),
    y: -40,
    radius: radius, 
    type: type,
    color: color,
    speed: speed,
    hitsNeeded: hitsNeeded
  });
}

function updateAndDrawBubbles() {
  spawnTimer++;
  if (spawnTimer > 38) { 
    spawnBubble();
    spawnTimer = 0;
  }

  for (let i = bubbles.length - 1; i >= 0; i--) {
    let b = bubbles[i];
    b.y += b.speed;

    // Renderizado del cuerpo translúcido neón
    ctx.fillStyle = b.color + "25"; 
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();

    // Detalle de brillo estético superior izquierdo
    ctx.fillStyle = "#ffffff66";
    ctx.beginPath();
    ctx.arc(b.x - 10, b.y - 10, 7, 0, 2 * Math.PI);
    ctx.fill();

    if (b.type === "blindada" && b.hitsNeeded === 2) {
      ctx.fillStyle = b.color;
      ctx.font = "bold 14px sans-serif";
      ctx.fillText("2X", b.x - 9, b.y + 5);
    }

    // Pérdida si escapa al borde inferior
    if (b.y - b.radius > CANVAS_HEIGHT) {
      bubbles.splice(i, 1);
      lives--;
      updateLivesDisplay();

      if (lives <= 0) {
        gameOver();
      }
    }
  }
}

// ════════════════════════════════════════════════════════════════
// COMPROBACIÓN SÍNCRONA DE COLISIÓN DIRECTA
// ════════════════════════════════════════════════════════════════
function checkBubblePop(px, py) {
  // Como px ya está invertida correctamente desde la captura en onHandResults,
  // la comparación espacial de distancias ahora es directa y 100% simétrica.
  for (let i = bubbles.length - 1; i >= 0; i--) {
    let b = bubbles[i];
    
    const dist = Math.sqrt(Math.pow(px - b.x, 2) + Math.pow(py - b.y, 2));

    // Margen de comodidad extra añadido al radio de la burbuja agrandada
    if (dist < b.radius + 35) { 
      b.hitsNeeded--;

      if (b.hitsNeeded <= 0) {
        if (b.type === "normal") score += 1;
        else if (b.type === "blindada") score += 2;
        else if (b.type === "veloz") score += 2;

        scoreDisplay.textContent = score;
        bubbles.splice(i, 1);
      } else {
        b.color = "#ffaa00"; // Grieta visual (Dorado)
      }
      break; 
    }
  }
}

function updateLivesDisplay() {
  let heartsStr = "";
  for (let i = 0; i < lives; i++) {
    heartsStr += "❤️";
  }
  livesDisplay.textContent = heartsStr || "💀";
}