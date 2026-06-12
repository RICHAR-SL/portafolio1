const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const accessoryInput = document.getElementById("accessoryInput");
const accessoryTypeSelect = document.getElementById("accessoryType");
const saveBtn = document.getElementById("saveBtn");
const clearBtn = document.getElementById("clearBtn");

let activeAccessories = [];
let lastLandmarks = null; // Guardamos el último estado válido del rostro para la captura

// --- SISTEMA DE ORDEN DE CAPAS (Z-INDEX) ---
const LAYER_PRIORITY = {
    "ojos": 1,       
    "boca": 2,       
    "mejilla": 3,
    "arete": 4,
    "nariz": 5,      
    "gafas": 6,      
    "sombrero": 7,   
    "chalina": 8     
};

function resizeCanvas() {
    canvas.width = video.clientWidth;
    canvas.height = video.clientHeight;
}
window.addEventListener("resize", resizeCanvas);

// --- INICIALIZACIÓN DE MEDIAPIPE FACE MESH ---
const faceMesh = new FaceMesh({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
});

faceMesh.setOptions({
    maxNumFaces: 1,
    refineLandmarks: true,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7
});

function getCoordinates(landmark, w = canvas.width, h = canvas.height) {
    return {
        x: landmark.x * w,
        y: landmark.y * h,
        z: landmark.z
    };
}

function getEyeAperture(upper, lower) {
    return Math.abs(upper.y - lower.y);
}

// --- FUNCIÓN CENTRAL DE PINTADO DE ACCESORIOS ---
// Separamos la lógica de dibujo para poder reutilizarla tanto en la pantalla en vivo como en la foto descargada
function drawAccessoriesOnContext(targetCtx, w, h, landmarks) {
    if (!landmarks) return;

    const noseBridge = getCoordinates(landmarks[6], w, h);     
    const noseTip = getCoordinates(landmarks[1], w, h);        
    const forehead = getCoordinates(landmarks[10], w, h);      
    const philtrum = getCoordinates(landmarks[164], w, h);     
    const leftEarLog = getCoordinates(landmarks[234], w, h);    
    const rightEarLog = getCoordinates(landmarks[454], w, h);   
    const leftPupil = getCoordinates(landmarks[468], w, h);    
    const rightPupil = getCoordinates(landmarks[473], w, h);   
    const chin = getCoordinates(landmarks[152], w, h);

    const upperLip = getCoordinates(landmarks[0], w, h);
    const lowerLip = getCoordinates(landmarks[17], w, h);
    const leftNostril = getCoordinates(landmarks[242], w, h);  
    const rightNostril = getCoordinates(landmarks[462], w, h); 

    const leftUpperLid = getCoordinates(landmarks[159], w, h);
    const leftLowerLid = getCoordinates(landmarks[145], w, h);
    const rightUpperLid = getCoordinates(landmarks[386], w, h);
    const rightLowerLid = getCoordinates(landmarks[374], w, h);

    const faceWidth = Math.sqrt(Math.pow(rightEarLog.x - leftEarLog.x, 2) + Math.pow(rightEarLog.y - leftEarLog.y, 2));
    const angleRoll = Math.atan2(rightEarLog.y - leftEarLog.y, rightEarLog.x - leftEarLog.x);
    
    const zDifference = rightEarLog.z - leftEarLog.z;
    const scaleXFactor = Math.cos(zDifference * 1.5); 

    const eyeSize = faceWidth * 0.10; 
    const leftEyeOpen = getEyeAperture(leftUpperLid, leftLowerLid) > (faceWidth * 0.022);
    const rightEyeOpen = getEyeAperture(rightUpperLid, rightLowerLid) > (faceWidth * 0.022);

    // Ordenamiento por prioridad de capas
    const sortedAccessories = [...activeAccessories].sort((a, b) => {
        return (LAYER_PRIORITY[a.type.toLowerCase().trim()] || 0) - (LAYER_PRIORITY[b.type.toLowerCase().trim()] || 0);
    });

    sortedAccessories.forEach(item => {
        if (!item.img.complete) return;

        const typeNormalized = item.type.toLowerCase().trim();

        if (typeNormalized === "ojos" || typeNormalized === "ojo") {
            const aspect = item.img.height / item.img.width;
            if (leftEyeOpen) {
                targetCtx.save(); targetCtx.translate(leftPupil.x, leftPupil.y); targetCtx.rotate(angleRoll);
                targetCtx.scale(scaleXFactor, 1);
                targetCtx.drawImage(item.img, -eyeSize / 2, -(eyeSize * aspect) / 2, eyeSize, eyeSize * aspect);
                targetCtx.restore();
            }
            if (rightEyeOpen) {
                targetCtx.save(); targetCtx.translate(rightPupil.x, rightPupil.y); targetCtx.rotate(angleRoll);
                targetCtx.scale(scaleXFactor, 1);
                targetCtx.drawImage(item.img, -eyeSize / 2, -(eyeSize * aspect) / 2, eyeSize, eyeSize * aspect);
                targetCtx.restore();
            }
            return; 
        }

        targetCtx.save();
        
        let targetX = noseBridge.x;
        let targetY = noseBridge.y;
        let scaleWidth = faceWidth;
        let yOffset = 0;

        switch (typeNormalized) {
            case "gafas":
                targetX = noseBridge.x;
                targetY = noseBridge.y;
                scaleWidth = faceWidth * 1.05;
                break;

            case "sombrero":
            case "gorra / peluca":
                targetX = forehead.x;
                targetY = forehead.y;
                scaleWidth = faceWidth * 1.45;
                yOffset = -(scaleWidth * 0.18); 
                break;

            case "bigote":
                targetX = philtrum.x;
                targetY = philtrum.y;
                scaleWidth = faceWidth * 0.55;
                break;

            case "nariz":
                targetCtx.restore();
                const renderPiercingNariz = (nostrilPt) => {
                    targetCtx.save();
                    targetCtx.translate(nostrilPt.x, nostrilPt.y);
                    targetCtx.rotate(angleRoll);
                    targetCtx.scale(scaleXFactor, 1);
                    const nWidth = faceWidth * 0.08;
                    const nAspect = item.img.height / item.img.width;
                    targetCtx.drawImage(item.img, -nWidth / 2, -(nWidth * nAspect) / 2, nWidth, nWidth * nAspect);
                    targetCtx.restore();
                };
                renderPiercingNariz(leftNostril);
                renderPiercingNariz(rightNostril);
                return;

            case "arete":
            case "arete / expansión / piercing":
                targetCtx.restore(); 
                const renderArete = (earPt) => {
                    targetCtx.save();
                    targetCtx.translate(earPt.x, earPt.y + (faceWidth * 0.09));
                    targetCtx.rotate(angleRoll);
                    const aWidth = faceWidth * 0.13;
                    const aAspect = item.img.height / item.img.width;
                    targetCtx.drawImage(item.img, -aWidth / 2, 0, aWidth, aWidth * aAspect);
                    targetCtx.restore();
                };
                renderArete(leftEarLog);
                renderArete(rightEarLog);
                return;

            case "chalina":
                targetX = chin.x;
                targetY = chin.y;
                scaleWidth = faceWidth * 1.8; 
                yOffset = scaleWidth * 0.42;   
                break;

            case "boca":
                targetX = (upperLip.x + lowerLip.x) / 2;
                targetY = (upperLip.y + lowerLip.y) / 2;
                scaleWidth = faceWidth * 0.45;
                break;

            case "mejilla":
                const leftCheekPt = getCoordinates(landmarks[50], w, h);
                targetX = leftCheekPt.x;
                targetY = leftCheekPt.y;
                scaleWidth = faceWidth * 0.25;
                break;

            case "menton":
                targetX = chin.x;
                targetY = chin.y;
                scaleWidth = faceWidth * 0.4;
                break;

            default:
                targetX = noseBridge.x;
                targetY = noseBridge.y;
                scaleWidth = faceWidth * 0.5;
                break;
        }

        targetCtx.translate(targetX, targetY);
        targetCtx.rotate(angleRoll);
        targetCtx.scale(scaleXFactor, 1); 

        const aspect = item.img.height / item.img.width;
        const scaleHeight = scaleWidth * aspect;

        targetCtx.drawImage(item.img, -scaleWidth / 2, -scaleHeight / 2 + yOffset, scaleWidth, scaleHeight);
        targetCtx.restore();
    });
}

// --- BUCLE DE PROCESAMIENTO GRÁFICO (REAL TIME) ---
faceMesh.onResults((results) => {
    if (canvas.width !== video.clientWidth || canvas.height !== video.clientHeight) {
        resizeCanvas();
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
        lastLandmarks = null;
        return;
    }

    // Guardamos las coordenadas actuales en una variable global segura para capturas sincrónicas
    lastLandmarks = results.multiFaceLandmarks[0];

    // Pintado de puntos diagnósticos en vivo
    const noseBridge = getCoordinates(lastLandmarks[6]);
    const noseTip = getCoordinates(lastLandmarks[1]);
    const leftEarLog = getCoordinates(lastLandmarks[234]);
    const rightEarLog = getCoordinates(lastLandmarks[454]);

    const puntosDiagnostico = [
        { pt: noseBridge, color: "#00ffcc" }, 
        { pt: noseTip, color: "#00ffff" },
        { pt: leftEarLog, color: "#ff3300" }, 
        { pt: rightEarLog, color: "#ff3300" }
    ];

    puntosDiagnostico.forEach(p => {
        ctx.beginPath(); ctx.arc(p.pt.x, p.pt.y, 3.5, 0, 2 * Math.PI);
        ctx.fillStyle = p.color; ctx.fill();
    });

    // Dibujamos los accesorios en la pantalla interactiva
    drawAccessoriesOnContext(ctx, canvas.width, canvas.height, lastLandmarks);
});

// --- GESTIÓN DINÁMICA DE LA INTERFAZ DE USUARIO ---
function createAccessoryUIItem(imgObject, type, filename) {
    const id = Date.now();
    activeAccessories.push({ id, img: imgObject, type });

    const card = document.createElement("div");
    card.className = "accessory-card";
    card.dataset.id = id;

    card.innerHTML = `
        <div class="card-info">
            <span class="card-name">${filename.substring(0, 15)}</span>
        </div>
        <button class="remove-card-btn">&times;</button>
    `;

    const list = document.getElementById("accessoriesList") || document.querySelector(".controls");
    if(list) list.appendChild(card);

    card.querySelector(".remove-card-btn").addEventListener("click", () => {
        activeAccessories = activeAccessories.filter(item => item.id !== id);
        card.remove();
    });
}

if(accessoryInput) {
    accessoryInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                createAccessoryUIItem(img, accessoryTypeSelect.value, file.name);
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    });
}

// --- SOLUCIÓN INTEGRAL AL GUARDADO DE IMAGEN ---
if(saveBtn) {
    saveBtn.addEventListener("click", () => {
        if (!lastLandmarks) {
            alert("Espera a que la cámara detecte tu rostro antes de tomar la foto.");
            return;
        }

        // Creación de un Canvas espejo temporal aislado en la memoria interna del navegador
        const outputCanvas = document.createElement("canvas");
        const outputCtx = outputCanvas.getContext("2d");

        // Usamos las dimensiones exactas de transmisión nativa del video
        outputCanvas.width = video.videoWidth || video.clientWidth;
        outputCanvas.height = video.videoHeight || video.clientHeight;

        // Paso 1: Plasmamos la imagen base real de la cámara web detrás de todo
        outputCtx.drawImage(video, 0, 0, outputCanvas.width, outputCanvas.height);

        // Paso 2: Forzamos el renderizado inmediato de los accesorios en las posiciones del mismo frame
        drawAccessoriesOnContext(outputCtx, outputCanvas.width, outputCanvas.height, lastLandmarks);

        // Paso 3: Descarga instantánea limpia
        const link = document.createElement("a");
        link.download = `captura_ar_${Date.now()}.jpg`;
        link.href = outputCanvas.toDataURL("image/jpeg", 0.95);
        link.click();
        
        // Limpieza de memoria explícita
        outputCanvas.remove();
    });
}

if(clearBtn) {
    clearBtn.addEventListener("click", () => {
        activeAccessories = [];
        const list = document.getElementById("accessoriesList") || document.querySelector(".accessory-card")?.parentElement;
        if(list && list.className !== "controls") list.innerHTML = "";
        accessoryInput.value = "";
    });
}

// --- CONFIGURACIÓN DE FLUJO MULTIMEDIA (WEBCAM) ---
async function setupWebcam() {
    const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }
    });
    video.srcObject = stream;
    return new Promise(resolve => {
        video.onloadedmetadata = () => {
            resizeCanvas();
            resolve(video);
        };
    });
}

setupWebcam().then(() => {
    const camera = new Camera(video, {
        onFrame: async () => {
            await faceMesh.send({ image: video });
        },
        width: 1280,
        height: 720
    });
    camera.start();
});