"""Aplicación local de lectura. No importa MT5 ni dispone de funciones de órdenes."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import time
from urllib.parse import urlsplit
import webbrowser

STATIC = Path(__file__).resolve().parent / "static"
DEFAULT_STATE = Path(os.environ.get("APPDATA", Path.home())) / "MetaQuotes/Terminal/Common/Files/SwingSeven/state-H4.json"


def read_state(path: Path) -> dict:
    try:
        with path.open("rb") as stream:
            raw = stream.read(2_000_001)
            stat = os.fstat(stream.fileno())
        if len(raw) > 2_000_000:
            raise ValueError("Archivo de estado demasiado grande")
        def reject_constant(value):
            raise ValueError(f"Constante JSON no válida: {value}")
        state = json.loads(raw.decode("utf-8-sig"), parse_constant=reject_constant)
        if not isinstance(state, dict) or state.get("version") != 1:
            raise ValueError("Formato de estado incompatible")
        rows = state.get("instruments")
        if not isinstance(rows, list) or len(rows) != 7 or not all(isinstance(row, dict) for row in rows):
            raise ValueError("Se esperaban siete instrumentos")
        age = max(0, time.time() - stat.st_mtime)
        return {"connected": age < 90 and state.get("demo") is True,
                "stale": age >= 90, "age_seconds": round(age, 1),
                "received_utc": datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat(),
                "state": state}
    except FileNotFoundError:
        return {"connected": False, "stale": True,
                "message": "Añade SwingSeven a un gráfico demo de MT5 para recibir los datos."}
    except (OSError, ValueError, UnicodeError) as exc:
        return {"connected": False, "stale": True, "message": f"Esperando un estado válido: {exc}"}


def make_handler(state_path: Path):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            host = self.headers.get("Host", "")
            allowed = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
            origin = self.headers.get("Origin")
            if host not in allowed or (origin and origin not in {"http://" + h for h in allowed}):
                self.send_error(403)
                return
            route = urlsplit(self.path).path
            routes = {"/": ("index.html", "text/html; charset=utf-8"),
                      "/app.js": ("app.js", "text/javascript; charset=utf-8"),
                      "/style.css": ("style.css", "text/css; charset=utf-8"),
                      "/signal-state.js": ("signal-state.js", "text/javascript; charset=utf-8"),
                      "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
                      "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
                      "/icons/icon.svg": ("icons/icon.svg", "image/svg+xml"),
                      **{f"/icons/{name}.png": (f"icons/{name}.png", "image/png")
                         for name in ("icon-192", "icon-512", "maskable-512")}}
            if route == "/api/health":
                body = json.dumps({"app": "SwingSeven", "version": 1}).encode()
                content_type = "application/json"
            elif route == "/api/state":
                body = json.dumps(read_state(state_path), ensure_ascii=False, allow_nan=False).encode()
                content_type = "application/json; charset=utf-8"
            elif route in routes:
                name, content_type = routes[route]
                body = (STATIC / name).read_bytes()
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self' https:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=Path, default=DEFAULT_STATE)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(args.state))
    if args.open:
        webbrowser.open(f"http://127.0.0.1:{args.port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
