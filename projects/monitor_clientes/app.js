/**
 * app.js - Monitor de Afluencia Ligero (Línea Vertical Edge)
 * Control de Trayectoria de Izquierda (Afuera) a Derecha (Adentro) con Memoria Estática
 */

"use strict";

// CONFIGURACIÓN DE PARÁMETROS INTERNOS
const AFORO_MAXIMO     = 5; 
const TIENDA_ID        = "TIENDA-HYO-01";

let model              = null; 
let videoStream        = null;
let isMonitoring       = false;
let clientCount        = 0;
let animationFrameId   = null; 

// ════════════════════════════════════════════════════════════════
// REGISTRO DE MEMORIA SENSORIAL (TRAZABILIDAD VERTICAL)
// ════════════════════════════════════════════════════════════════
let personaEstabaIzquierda = false; // Memoria del fotograma anterior
let bloqueadoPorPresencia  = false; // Candado para evitar rebotes horizontales
let fotogramasVacios       = 0;     // Histéresis contra parpadeos de la IA

// Inyección de Elementos DOM
const btnToggle        = document.getElementById("btnToggle");
const video            = document.getElementById("webcam");
const canvas           = document.getElementById("canvasOverlay");
const counterDisplay   = document.getElementById("counterDisplay");
const statusCard       = document.getElementById("statusCard");

// INICIALIZACIÓN CDN (INTERNET)
window.addEventListener("DOMContentLoaded", async () => {
  btnToggle.disabled = true;
  btnToggle.textContent = "⏳ Cargando IA...";
  
  try {
    model = await cocoSsd.load({ base: "lite_mobilenet_v2" }); 
    btnToggle.disabled = false;
    btnToggle.textContent = "🎥 Iniciar Monitor";
  } catch (error) {
    console.error("Error al montar infraestructura IA:", error);
    btnToggle.textContent = "❌ Requiere Internet para iniciar";
  }

  btnToggle.addEventListener("click", toggleMonitoring);
});

// ADMINISTRADOR DE INICIO / PARADA
async function toggleMonitoring() {
  if (!isMonitoring) {
    try {
      clientCount = 0; 
      counterDisplay.textContent = "0";
      personaEstabaIzquierda = false;
      bloqueadoPorPresencia = false;
      fotogramasVacios = 0;

      videoStream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 640, height: 480 } 
      });
      video.srcObject = videoStream;
      
      await new Promise((resolve) => video.onloadedmetadata = resolve);
      video.play();
      
      isMonitoring = true;
      btnToggle.textContent = "🛑 Detener Monitor";
      btnToggle.style.backgroundColor = "#ef4444"; 
      
      updateStatusDisplay();
      animationFrameId = requestAnimationFrame(predictFrame);
    } catch (err) {
      alert("Fallo de hardware de video: " + err);
    }
  } else {
    isMonitoring = false;
    
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    if (videoStream) {
      videoStream.getTracks().forEach(track => track.stop());
      videoStream = null;
    }
    video.srcObject = null;
    video.pause();
    
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    btnToggle.textContent = "🎥 Iniciar Monitor";
    btnToggle.style.backgroundColor = "#22c55e"; 

    exportSessionReport();
  }
}

// PROCESADOR DE VIDEO EN EL BORDE (EDGE DE INFERENCIA)
async function predictFrame() {
  if (!isMonitoring) return; 

  try {
    const predictions = await model.detect(video);
    
    if (!isMonitoring) return; 

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // 1. Trazar Línea Virtual Vertical en el centro exacto (X = 320)
    const lineX = canvas.width / 2;
    ctx.strokeStyle = "#ffa500"; // Naranja Industrial
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lineX, 0);
    ctx.lineTo(lineX, canvas.height);
    ctx.stroke();

    // Textos indicadores en pantalla para el operario
    ctx.fillStyle = "rgba(161, 161, 170, 0.6)";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText("IZQUIERDA (AFUERA)", 20, 30);
    ctx.fillText("DERECHA (ADENTRO)", canvas.width - 180, 30);

    let alguienEstaEnLaLinea = false;
    let posicionActualX = 0;
    let personaDetectada = false;

    predictions.forEach(prediction => {
      if (prediction.class === "person") {
        const [x, y, width, height] = prediction.bbox;
        const centerX = x + (width / 2); // Punto medio en el eje X

        personaDetectada = true;
        posicionActualX = centerX;

        // Cambia el color del recuadro si el candado está activo
        ctx.strokeStyle = bloqueadoPorPresencia ? "#3b82f6" : "#00ff00"; 
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, width, height);

        // Validar si el centroide de la persona está cruzando el rango del sensor (Umbral de 30px)
        if (Math.abs(centerX - lineX) < 30) {
          alguienEstaEnLaLinea = true;
        }
      }
    });

    // ════════════════════════════════════════════════════════════════
    // MÁQUINA DE ESTADOS REFORZADA (ANÁLISIS DE ORIGEN Y CRUCE)
    // ════════════════════════════════════════════════════════════════
    if (personaDetectada) {
      // Si la persona se encuentra claramente a la izquierda (Afuera), guardamos su origen
      if (posicionActualX < (lineX - 30)) {
        personaEstabaIzquierda = true;
      }
      
      // Si aparece de golpe a la derecha profunda, anulamos su procedencia de entrada
      if (posicionActualX > (lineX + 50) && !alguienEstaEnLaLinea && !bloqueadoPorPresencia) {
        personaEstabaIzquierda = false;
      }
    }

    if (alguienEstaEnLaLinea) {
      fotogramasVacios = 0; // Reiniciar filtro por detección en tiempo real

      // SÓLO CUENTA SI: Está tocando la línea, el sensor no está bloqueado, Y proviene de la izquierda
      if (!bloqueadoPorPresencia && personaEstabaIzquierda) {
        clientCount++;
        counterDisplay.textContent = clientCount;
        updateStatusDisplay();
        
        bloqueadoPorPresencia = true; // Bloqueo inmediato del torniquete
      } 
      // Si está en la línea pero NO vino de la izquierda, se le bloquea para que no sume al moverse
      else if (!bloqueadoPorPresencia && !personaEstabaIzquierda) {
        bloqueadoPorPresencia = true; 
      }
    } else {
      // Filtro de Histéresis: Esperar 12 fotogramas vacíos continuos para liberar el sensor
      if (bloqueadoPorPresencia) {
        fotogramasVacios++;
        if (fotogramasVacios > 12) {
          bloqueadoPorPresencia = false;
          personaEstabaIzquierda = false; // Resetear procedencia para el siguiente ciclo
          fotogramasVacios = 0;
        }
      }
    }

    if (isMonitoring) {
      animationFrameId = requestAnimationFrame(predictFrame);
    }
  } catch (err) {
    console.error("Error crítico de inferencia en fotograma:", err);
    if (isMonitoring) {
      animationFrameId = requestAnimationFrame(predictFrame);
    }
  }
}

// CONTROL DE ALERTAS VISUALES DE AFORO
function updateStatusDisplay() {
  if (clientCount >= AFORO_MAXIMO) {
    statusCard.style.backgroundColor = "#ef4444"; 
    statusCard.querySelector("h2").textContent = "🚫 AFORO COMPLETO";
  } else if (isMonitoring) {
    statusCard.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
    statusCard.querySelector("h2").textContent = "🟢 LOCAL DISPONIBLE";
  } else {
    statusCard.style.backgroundColor = "rgba(255, 255, 255, 0.03)";
    statusCard.querySelector("h2").textContent = "SISTEMA EN ESPERA";
  }
}

// PROVOCAR EXPORTACIÓN DE ARCHIVO CIERRE DE TURNO
function exportSessionReport() {
  const sessionReport = {
    id_reporte: "REP-" + Date.now(),
    tienda: TIENDA_ID,
    timestamp_cierre: new Date().toISOString(),
    conteo_final_clientes: clientCount,
    limite_permitido: AFORO_MAXIMO,
    alerta_aforo_superado: clientCount >= AFORO_MAXIMO ? "SÍ" : "NO",
    configuracion_sensor: "LINEA_VERTICAL_X320"
  };

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(sessionReport, null, 2));
  const downloadAnchor = document.createElement("a");
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `cierre_vertical_${TIENDA_ID}_${Date.now()}.json`);
  
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();

  clientCount = 0;
  counterDisplay.textContent = "0";
  updateStatusDisplay();
  
  alert("📊 Reporte de Turno Vertical Procesado.\nSe descargó el JSON de control local.");
}