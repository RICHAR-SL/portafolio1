# 🤖 Lab de Visión Artificial Gestual — Portafolio Interactivo

¡Bienvenido a mi laboratorio de IA en el navegador! Este repositorio reúne un conjunto de **7 prototipos web interactivos** donde el hardware convencional queda en segundo plano: aquí, **tu cámara web es el único controlador**. Utilizando modelos avanzados de inteligencia artificial y visión por computadora, el sistema interpreta tus manos, cuerpo y voz en tiempo real sin enviar datos a ningún servidor externo (Procesamiento 100% Edge/Cliente).

🚀 **[Ver el Portafolio en Vivo](https://tu-usuario.github.io/tu-repositorio/)** *(Reemplaza esto con tu enlace de GitHub Pages)*

---

## 🛠️ Tecnologías y Librerías Utilizadas

El núcleo del proyecto se basa en optimizar la inferencia de modelos de Machine Learning directamente en el cliente mediante aceleración por hardware (WebGL):

* **MediaPipe Hands & Pose:** Seguimiento tridimensional de 21 puntos clave en manos y landmarks corporales.
* **TensorFlow.js & COCO-SSD:** Localización y clasificación inmutable de objetos locales en tiempo real.
* **Web Speech API:** Procesamiento de lenguaje natural (STT) continuo con detección de palabras clave locales.
* **Tone.js & Web Audio API:** Síntesis y manipulación de audio digital basado en dinámicas de movimiento físico.
* **HTML5 Canvas & CSS 3D:** Renderizado fluido con suavizado inercial (EMA) para eliminar el jitter de la cámara.

---

## 🗂️ Estructura de los 7 Proyectos Integrados

El portafolio organiza y centraliza de forma interactiva los siguientes módulos funcionales distribuidos en el directorio `projects/`:

### 01. Bubble Pop AI (`/bubble-pop`)
* **Descripción:** Juego arcade interactivo controlado enteramente por visión artificial.
* **Mecánica de IA:** Tracking de los dedos pulgar e índice. Al detectar el gesto de pinza (coincidencia de coordenadas), explota burbujas con propiedades y puntajes dinámicos en un bucle de juego continuo.

### 02. Monitor de Aforo Edge (`/monitor_clientes`)
* **Descripción:** Sistema automatizado de seguridad e inteligencia comercial para control de aforo.
* **Mecánica de IA:** Ejecución local del modelo COCO-SSD que traza una línea virtual de cruce para contar de forma bidireccional la entrada y salida de personas, disparando alertas de capacidad.

### 03. Arpa Láser v3 (`/arpa`)
* **Descripción:** Instrumento musical virtual y gestual sin contacto físico.
* **Mecánica de IA:** Mapeo de la velocidad de movimiento de los 5 dedos independientes para disparar notas sintetizadas mediante `Tone.js`. La mano secundaria modula el volumen mediante distancia euclidiana.

### 04. Pizarra Virtual (`/pizarra`)
* **Descripción:** Suite de dibujo digital interactivo en el aire.
* **Mecánica de IA:** Un pincel digital estabilizado mediante filtros de media móvil exponencial (EMA). Cambia dinámicamente entre modos de trazo continuo, borrador gestual o modo espera según la configuración de la mano.

### 05. Notas por Voz Inteligentes (`/notas-voz`)
* **Descripción:** Sistema de dictado industrial manos libres para reportes operativos.
* **Mecánica de IA:** Reconocimiento de voz continuo que permanece a la escucha de una palabra clave de activación (*Wake Word*: "Activar Notas") para estructurar y exportar data en JSON de forma automatizada.

### 06. Coverflow Gallery 3D (`/coverflow-gallery`)
* **Descripción:** Carrusel multimedia inmersivo con interfaz espacial tridimensional.
* **Mecánica de IA:** Captura gestos laterales de arrastre (*swipe*) en el aire, aplicando aceleración de hardware para transiciones suaves de perspectiva en la galería.

### 07. Probador Virtual (`/probador-virtual`)
* **Descripción:** Módulo interactivo de e-commerce enfocado en indumentaria digital.
* **Mecánica de IA:** Estimación de pose para realizar segmentación y tracking corporal continuo, adaptando, escalando y superponiendo capas gráficas de prendas sobre el usuario en tiempo real.

---

## 💻 Ejecución Local y Despliegue

Debido a que los modelos de MediaPipe y TensorFlow requieren aislar los buffers de memoria por seguridad en el navegador (políticas COOP/COEP), es necesario correr los archivos bajo un servidor local seguro o HTTPS.

### Opción A: Servidor rápido con Python
Abre tu terminal en la raíz del proyecto y ejecuta:
```bash
python -m http.server 5500
