"""Publica únicamente el estado demo de SwingSeven por HTTPS. Nunca conecta ni opera en MT5."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import time
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

from server import DEFAULT_STATE, read_state


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # Nunca reenviar la clave de publicación a otro destino.


def endpoint(base: str) -> str:
    url = urlsplit(base)
    if url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment or url.path not in ('', '/'):
        raise ValueError('Usa la URL base HTTPS del servicio, sin rutas ni claves.')
    return base.rstrip('/') + '/api/state'


def publish(base: str, token: str, state_path: Path) -> bool:
    payload = read_state(state_path)
    if not payload.get('connected'):
        return False
    state = payload['state']
    stamp = state.get('updated_utc')
    if not isinstance(stamp, (int, float)) or not -30 <= time.time() - stamp < 90:
        return False
    request = Request(endpoint(base), data=json.dumps(state, allow_nan=False).encode('utf-8'),
                      headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}, method='POST')
    with build_opener(NoRedirect).open(request, timeout=10) as response:
        if response.status != 200 or json.load(response).get('accepted') is not True:
            raise ValueError('El servicio no confirmó la publicación.')
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default=os.environ.get('SWINGSEVEN_API_URL', ''))
    parser.add_argument('--state', type=Path, default=DEFAULT_STATE)
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    token = os.environ.get('SWINGSEVEN_WRITE_TOKEN', '')
    endpoint(args.url)
    if len(token) < 32:
        parser.error('Configura SWINGSEVEN_WRITE_TOKEN con al menos 32 caracteres; no uses la contraseña de XM.')
    while True:
        try:
            sent = publish(args.url, token, args.state)
            print('Estado demo publicado.' if sent else 'Esperando un estado demo actual de MT5.', flush=True)
        except Exception:
            # Evitar registrar URL, claves, contenido de cuenta o respuestas del proveedor.
            print('No se pudo publicar. Revisa servicio, conexión y clave del puente.', flush=True)
            if args.once:
                raise SystemExit(1)
        if args.once:
            return
        time.sleep(15)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
