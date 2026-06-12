#!/usr/bin/env python3
"""
server.py — Servidor local para la Galería Interactiva Coveflow

Requisitos:
  Python 3.7+  (sin dependencias externas)

Uso:
  python server.py              # Puerto por defecto: 8080
  python server.py --port 3000  # Puerto personalizado

La cámara web solo funciona en contextos seguros (HTTPS o localhost).
Este servidor sirve en localhost, lo que satisface el requisito del navegador.
"""

import argparse
import http.server
import os
import socketserver
import sys
import webbrowser
from pathlib import Path

# ── Colores ANSI para terminal ───────────────────────────────────
RESET  = "\033[0m"
BOLD   = "\033[1m"
GREEN  = "\033[32m"
CYAN   = "\033[36m"
YELLOW = "\033[33m"
RED    = "\033[31m"
DIM    = "\033[2m"


class GalleryHandler(http.server.SimpleHTTPRequestHandler):
    """Handler que añade cabeceras CORS y COOP/COEP necesarias
    para SharedArrayBuffer (requerido por TensorFlow.js WebGL)."""

    def end_headers(self):
        # Cabeceras de aislamiento de origen cruzado
        self.send_header("Cross-Origin-Opener-Policy",   "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "cross-origin")
        # Cache corto para desarrollo
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()

    def log_message(self, format, *args):
        """Formato de log limpio y coloreado."""
        code = args[1] if len(args) > 1 else "???"
        color = GREEN if str(code).startswith("2") else (
                YELLOW if str(code).startswith("3") else RED)
        print(f"  {DIM}{self.address_string()}{RESET}  "
              f"{color}{args[1]}{RESET}  {args[0] % args[2:] if len(args) > 2 else args[0]}")


def run(port: int = 8080) -> None:
    # Cambiar al directorio donde está este script
    script_dir = Path(__file__).parent.resolve()
    os.chdir(script_dir)

    # Verificar archivos del proyecto
    required = ["index.html", "style.css", "app.js"]
    missing  = [f for f in required if not (script_dir / f).exists()]
    if missing:
        print(f"{RED}✗  Archivos faltantes: {', '.join(missing)}{RESET}")
        print(f"   Asegúrate de ejecutar server.py desde la carpeta del proyecto.")
        sys.exit(1)

    # Buscar puerto libre si el solicitado está ocupado
    actual_port = port
    for p in range(port, port + 10):
        try:
            with socketserver.TCPServer(("", p), GalleryHandler) as _:
                actual_port = p
                break
        except OSError:
            continue
    else:
        print(f"{RED}✗  No se encontró un puerto libre entre {port} y {port + 9}{RESET}")
        sys.exit(1)

    url = f"http://localhost:{actual_port}"

    # Banner de inicio
    print()
    print(f"  {BOLD}{'─'*46}{RESET}")
    print(f"  {BOLD}{CYAN}  🖼️  Galería Interactiva — Gestos Espaciales  {RESET}")
    print(f"  {BOLD}{'─'*46}{RESET}")
    print(f"  {GREEN}✓{RESET}  Backend TF.js: WebGL (GPU del cliente)")
    print(f"  {GREEN}✓{RESET}  Modelo: MoveNet Lightning")
    print(f"  {GREEN}✓{RESET}  Cabeceras COOP/COEP configuradas")
    print()
    print(f"  {BOLD}Servidor:{RESET}  {CYAN}{url}{RESET}")
    print(f"  {DIM}Directorio: {script_dir}{RESET}")
    print()
    print(f"  {YELLOW}⚠  Permite el acceso a la cámara en el navegador{RESET}")
    print(f"  {DIM}  Presiona Ctrl+C para detener{RESET}")
    print(f"  {'─'*46}")
    print()

    # Abrir navegador automáticamente
    try:
        webbrowser.open(url)
    except Exception:
        pass

    # Iniciar servidor
    with socketserver.TCPServer(("", actual_port), GalleryHandler) as httpd:
        httpd.allow_reuse_address = True
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print(f"\n\n  {YELLOW}⏹  Servidor detenido.{RESET}\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Servidor local para la Galería Interactiva Coveflow"
    )
    parser.add_argument(
        "--port", "-p",
        type=int,
        default=8080,
        help="Puerto HTTP (por defecto: 8080)"
    )
    args = parser.parse_args()
    run(args.port)
