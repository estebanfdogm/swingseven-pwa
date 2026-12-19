# SwingSeven PWA

Panel en español, instalable en Android, para EUR/USD, USD/CAD, oro, USD/JPY,
bitcoin, GBP/USD y AUD/USD. Muestra las señales del indicador SwingSeven de MT5:
preparación, activación teórica, stop inicial y trailing. No calcula señales nuevas
en el teléfono ni envía órdenes. Reglas actuales sin cambios; Fibonacci no está integrado.

## Qué funciona

- Interfaz adaptable, manifiesto, iconos Android y service worker.
- Funciona en GitHub Pages, incluso bajo `/swingseven-pwa/`.
- Interfaz disponible sin Internet; las señales no se guardan en caché.
- Al caducar una lectura (90 segundos), se ocultan niveles y se pausan avisos.
- Avisos opcionales del sistema por cambios de vela, mientras el panel puede actualizarse.
- Servicio privado de lectura y puente saliente desde Windows. No expone el PC a Internet.
- Presupuesto informativo: 100 USD demo y 0,50 USD por operación. El panel no aprueba lotes.

## Publicar la interfaz

Este directorio es la raíz del repositorio independiente `swingseven-pwa`.
En GitHub → Settings → Pages, elegir **GitHub Actions** como fuente.
El workflow `.github/workflows/pages.yml` publica únicamente `static/`.
El sitio esperado es `https://estebanfdogm.github.io/swingseven-pwa/`.
La interfaz puede publicarse antes de conectar MT5; mostrará que faltan datos.
Nunca subir exportaciones de cuenta, contraseñas, tokens ni archivos `.env`.

## Servicio de señales (Cloudflare Workers)

Requiere una cuenta propia de Cloudflare. No es necesario alojar MT5 en Cloudflare;
MT5 sigue ejecutándose en Windows. El servicio almacena únicamente el último estado
demo y utiliza un Durable Object con almacenamiento SQLite consistente.
Revisar las cuotas y condiciones vigentes del proveedor antes del despliegue.

Desde `cloud/`, con Node.js instalado:

```powershell
npx wrangler login
npx wrangler deploy
npx wrangler secret put READ_TOKEN
npx wrangler secret put WRITE_TOKEN
```

Crear **dos claves distintas**, aleatorias, de al menos 32 caracteres; las órdenes
`secret put` las solicitan de forma interactiva. No reutilizar ninguna contraseña.
No incluirlas en el repositorio ni en una URL. Hasta configurar ambas, el servicio
rechaza las consultas. `ALLOWED_ORIGIN` en `cloud/wrangler.jsonc` debe coincidir con
el origen del sitio (sin la ruta del repositorio).

## Puente de Windows

En MT5 demo, mantener SwingSeven activo con `InpExportDashboard=true`.
El puente solo lee el JSON exportado y lo envía al servicio por HTTPS.
No importa MetaTrader5 y no posee funciones de trading.

Desde este directorio, configurar las variables de entorno de la sesión de PowerShell:

```powershell
$env:SWINGSEVEN_API_URL = 'https://swingseven-api.TU-CUENTA.workers.dev'
$bridgeSecret = Read-Host 'Clave WRITE_TOKEN del puente' -AsSecureString
$env:SWINGSEVEN_WRITE_TOKEN = [System.Net.NetworkCredential]::new('', $bridgeSecret).Password
python bridge.py
```

El PC y MT5 deben permanecer encendidos y conectados. El puente publica cada 15 segundos;
si se detiene, el servicio y la web marcan los datos como caducados. Para D1:
`python bridge.py --state "$env:APPDATA/MetaQuotes/Terminal/Common/Files/SwingSeven/state-D1.json"`.
Esta versión publica una sola temporalidad activa por servicio.

## Conectar e instalar en Android

1. Abrir la dirección del sitio en Chrome.
2. En **Conexión y alertas**, introducir la URL base HTTPS del Worker y su `READ_TOKEN`.
3. Pulsar **Conectar**. La URL se recuerda; la clave queda en `sessionStorage` y puede
   volver a solicitarse al abrir una nueva sesión.
4. Pulsar **Instalar aplicación** cuando aparezca, o usar el menú de Chrome.
5. Pulsar **Activar avisos** y conceder permiso si se desean notificaciones.

Los avisos se detectan mientras la aplicación está abierta. Android puede pausar las
actualizaciones en segundo plano. **No hay Web Push con la PWA cerrada** en esta versión.
Al reconectar se toma una nueva referencia; no hay historial remoto ni recuperación
de eventos perdidos. El panel muestra los cambios observados durante la sesión.

Para avisos con el panel cerrado: configurar el MetaQuotes ID del móvil en
MT5 de escritorio → Herramientas → Opciones → Notificaciones; probar allí el envío,
y activar `InpPush=true` en el indicador. No requiere una orden de trading.
Revisar la ayuda de MT5 si cambia la interfaz de configuración.

## Local y comprobaciones

`python server.py --open` abre el panel con el archivo H4 de MT5.
`node --test cloud/worker.test.mjs` comprueba autenticación, caducidad, esquema y
separación de claves. Las pruebas no conectan con una cuenta ni envían órdenes.

Las señales son propuestas teóricas; no representan posiciones abiertas ni una
estrategia de rentabilidad validada. Spread, swaps, comisión y riesgo agregado USD
requieren validación aparte. Si el lote mínimo supera el presupuesto con un stop
estructural y costes, descartar la entrada. Cualquier orden demo exige control de
riesgo, vista previa y confirmación explícita fuera de este panel.
