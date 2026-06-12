const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const saveBtn = document.getElementById("saveBtn");
const clearBtn = document.getElementById("clearBtn");
const bgInput = document.getElementById("bgInput");

const drawingCanvas = document.createElement("canvas");
const drawingCtx = drawingCanvas.getContext("2d");

let backgroundImage = null;

function resizeCanvases() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    drawingCanvas.width = window.innerWidth;
    drawingCanvas.height = window.innerHeight;

    drawingCtx.lineCap = "round";
    drawingCtx.lineJoin = "round";
}
resizeCanvases();

let previousX = null;
let previousY = null;

// --- CONFIGURACIÓN DE COLORES (PALETA LATERAL) ---
let currentColor = "#00ff88"; // Color inicial por defecto
const colorsPalette = [
    { name: "Neon", hex: "#00ff88" },
    { name: "Rojo", hex: "#e53935" },
    { name: "Naranja", hex: "#ff9100" },
    { name: "Amarillo", hex: "#ffea00" },
    { name: "Azul", hex: "#00b0ff" },
    { name: "Morado", hex: "#d500f9" },
    { name: "Blanco", hex: "#ffffff" }
];
const paletteWidth = 60; // Ancho de la barra de selección izquierda

// --- BÚFER PARA FILTRO DE SUAVIZADO (ANTI-TIEMBLO) ---
const SMOOTHING_FACTOR = 4;
let coordHistoryX = [];
let coordHistoryY = [];

// --- CONFIGURACIÓN ULTRA-TOLERANTE ANTI-CORTES ---
const PINCH_START_THRESHOLD = 0.040;
const PINCH_END_THRESHOLD = 0.065;
let isCurrentlyDrawing = false;
let currentMode = "brush"; // Modos: "brush", "eraser", "palette"

let missingFramesCounter = 0;
const MAX_MISSING_FRAMES = 6;

const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]
];

function distance(p1, p2) {
    return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
}

function smoothCoordinates(targetX, targetY) {
    coordHistoryX.push(targetX);
    coordHistoryY.push(targetY);

    if (coordHistoryX.length > SMOOTHING_FACTOR) {
        coordHistoryX.shift();
        coordHistoryY.shift();
    }

    return {
        x: coordHistoryX.reduce((t, v) => t + v, 0) / coordHistoryX.length,
        y: coordHistoryY.reduce((t, v) => t + v, 0) / coordHistoryY.length
    };
}

// Renderiza la barra lateral de colores fija en la pantalla
function drawStaticPalette() {
    const segmentHeight = canvas.height / colorsPalette.length;

    colorsPalette.forEach((color, index) => {
        ctx.fillStyle = color.hex;
        ctx.fillRect(0, index * segmentHeight, paletteWidth, segmentHeight);

        // Indicador visual si el color está actualmente seleccionado
        if (currentColor === color.hex && currentMode !== "eraser") {
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 4;
            ctx.strokeRect(2, index * segmentHeight + 2, paletteWidth - 4, segmentHeight - 4);
        }
    });
}

function executeTrace(x, y) {
    if (previousX === null || previousY === null) {
        previousX = x;
        previousY = y;
        return;
    }

    const jumpDist = Math.sqrt(Math.pow(x - previousX, 2) + Math.pow(y - previousY, 2));
    if (jumpDist > 150 && isCurrentlyDrawing) {
        previousX = x;
        previousY = y;
        return;
    }

    drawingCtx.beginPath();
    drawingCtx.moveTo(previousX, previousY);
    drawingCtx.lineTo(x, y);

    if (currentMode === "eraser") {
        drawingCtx.globalCompositeOperation = "destination-out";
        drawingCtx.lineWidth = 40;
        drawingCtx.stroke();
    } else if (currentMode === "brush") {
        drawingCtx.globalCompositeOperation = "source-over";
        drawingCtx.lineWidth = 6;
        drawingCtx.strokeStyle = currentColor;
        drawingCtx.stroke();
    }

    previousX = x;
    previousY = y;
}

function stopDrawing() {
    previousX = null;
    previousY = null;
    coordHistoryX = [];
    coordHistoryY = [];
}

function drawUploadedBackground() {
    if (!backgroundImage) return;
    const canvasRatio = canvas.width / canvas.height;
    const imgRatio = backgroundImage.width / backgroundImage.height;
    let drawWidth, drawHeight, x, y;

    if (canvasRatio > imgRatio) {
        drawHeight = canvas.height;
        drawWidth = canvas.height * imgRatio;
    } else {
        drawWidth = canvas.width;
        drawHeight = canvas.width / imgRatio;
    }
    x = (canvas.width - drawWidth) / 2;
    y = (canvas.height - drawHeight) / 2;

    ctx.globalAlpha = 0.18;
    ctx.drawImage(backgroundImage, x, y, drawWidth, drawHeight);
    ctx.globalAlpha = 1.0;
}

function drawHandSkeleton(landmarks) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1.5;
    for (const connection of HAND_CONNECTIONS) {
        const start = landmarks[connection[0]];
        const end = landmarks[connection[1]];
        ctx.beginPath();
        ctx.moveTo((1 - start.x) * canvas.width, start.y * canvas.height);
        ctx.lineTo((1 - end.x) * canvas.width, end.y * canvas.height);
        ctx.stroke();
    }

    for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        const cx = (1 - lm.x) * canvas.width;
        const cy = lm.y * canvas.height;
        ctx.beginPath();
        ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);

        if (i === 4) ctx.fillStyle = "#ffaa00";       // Pulgar
        else if (i === 8) ctx.fillStyle = "#00ff88";  // Índice
        else if (i === 12) ctx.fillStyle = "#ff3d00"; // Medio
        else if (i === 16) ctx.fillStyle = "#d500f9"; // Anular (Paleta)
        else ctx.fillStyle = "#00e5ff";

        ctx.fill();
    }
}

async function setupCamera() {
    const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    video.srcObject = stream;
    return new Promise(resolve => {
        video.onloadedmetadata = () => resolve(video);
    });
}

const hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});

hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.8,
    minTrackingConfidence: 0.8
});

hands.onResults(results => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    drawUploadedBackground();
    ctx.drawImage(drawingCanvas, 0, 0);
    drawStaticPalette(); // Render de la paleta izquierda sobre los trazos

    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
        missingFramesCounter++;
        if (missingFramesCounter > MAX_MISSING_FRAMES) {
            isCurrentlyDrawing = false;
            stopDrawing();
        }
        return;
    }

    missingFramesCounter = 0;
    const landmarks = results.multiHandLandmarks[0];

    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const middleTip = landmarks[12];
    const ringTip = landmarks[16]; // Punta del dedo anular para paleta

    const brushPinch = distance(thumbTip, indexTip);
    const eraserPinch = distance(thumbTip, middleTip);
    const palettePinch = distance(thumbTip, ringTip);

    const rawX = (1 - indexTip.x) * canvas.width;
    const rawY = indexTip.y * canvas.height;

    const stabilized = smoothCoordinates(rawX, rawY);

    drawHandSkeleton(landmarks);

    // --- CONMUTADOR DE GESTOS OPERATIVOS ---
    if (palettePinch < PINCH_START_THRESHOLD && palettePinch < brushPinch && palettePinch < eraserPinch) {
        currentMode = "palette";
    } else if (eraserPinch < PINCH_START_THRESHOLD && eraserPinch < brushPinch) {
        currentMode = "eraser";
    } else if (brushPinch < PINCH_START_THRESHOLD) {
        currentMode = "brush";
    }

    // --- LÓGICA DE CONTROL SEGÚN EL MODO ACTIVO ---
    if (currentMode === "palette") {
        // Al pellizcar con el anular, calculamos sobre qué franja vertical está pasando el índice
        if (palettePinch < PINCH_END_THRESHOLD) {
            const segmentHeight = canvas.height / colorsPalette.length;
            const targetIndex = Math.floor(stabilized.y / segmentHeight);
            
            if (targetIndex >= 0 && targetIndex < colorsPalette.length) {
                currentColor = colorsPalette[targetIndex].hex;
            }
            
            // Cursor especial tipo mira para la paleta
            ctx.beginPath();
            ctx.arc(stabilized.x, stabilized.y, 14, 0, Math.PI * 2);
            ctx.strokeStyle = currentColor;
            ctx.lineWidth = 3;
            ctx.stroke();
        } else {
            currentMode = "brush"; // Si se suelta, regresa a modo pincel listo con el nuevo color
        }
    } else {
        // Flujo normal de Pintar o Borrar con control anti-cortes
        const activePinchDistance = currentMode === "eraser" ? eraserPinch : brushPinch;

        if (!isCurrentlyDrawing) {
            if (activePinchDistance < PINCH_START_THRESHOLD) {
                isCurrentlyDrawing = true;
            }
        } else {
            if (activePinchDistance > PINCH_END_THRESHOLD) {
                isCurrentlyDrawing = false;
            }
        }

        if (isCurrentlyDrawing) {
            executeTrace(stabilized.x, stabilized.y);

            ctx.beginPath();
            if (currentMode === "eraser") {
                ctx.arc(stabilized.x, stabilized.y, 20, 0, Math.PI * 2);
                ctx.strokeStyle = "rgba(255, 61, 0, 0.8)";
                ctx.lineWidth = 2;
                ctx.stroke();
            } else {
                ctx.arc(stabilized.x, stabilized.y, 8, 0, Math.PI * 2);
                ctx.strokeStyle = currentColor;
                ctx.lineWidth = 2;
                ctx.stroke();
            }
        } else {
            stopDrawing();

            ctx.beginPath();
            ctx.arc(stabilized.x, stabilized.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = currentMode === "eraser" ? "rgba(255, 61, 0, 0.5)" : currentColor;
            ctx.fill();
        }
    }
});

setupCamera().then(() => {
    const camera = new Camera(video, {
        onFrame: async () => {
            await hands.send({ image: video });
        },
        width: 1280,
        height: 720
    });
    camera.start();
});

bgInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => { backgroundImage = img; };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    }
});

clearBtn.addEventListener("click", () => {
    drawingCtx.clearRect(0, 0, drawingCanvas.width, drawingCanvas.height);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
});

saveBtn.addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "pizarra_color.png";
    link.href = drawingCanvas.toDataURL("image/png");
    link.click();
});

window.addEventListener("resize", () => {
    const tempImg = drawingCtx.getImageData(0, 0, drawingCanvas.width, drawingCanvas.height);
    resizeCanvases();
    drawingCtx.putImageData(tempImg, 0, 0);
});