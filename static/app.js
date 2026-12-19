'use strict';
const $ = id => document.getElementById(id);
const names = ['EURUSD#','USDCAD#','GOLD#','USDJPY#','BTCUSD#','GBPUSD#','AUDUSD#'];
const labels = {'EURUSD':'EUR/USD','USDCAD':'USD/CAD','GOLD':'Oro','USDJPY':'USD/JPY','BTCUSD':'Bitcoin','GBPUSD':'GBP/USD','AUDUSD':'AUD/USD'};
const displayName = s => labels[String(s).replace(/#$/,'')] || String(s);
let rows = [], selected = null, previous = new Map(), events = [], isLive = false;
let lastPayload = null, generation = 0, alertsEnabled = false, installPrompt = null;
let apiUrl = '', readToken = '', worker = null;
try { apiUrl = localStorage.getItem('s7-api') || ''; readToken = sessionStorage.getItem('s7-read-token') || ''; } catch (_) { /* Almacenamiento opcional. */ }
$('api-url').value = apiUrl;
$('read-token').value = readToken;
const localHost = ['localhost','127.0.0.1'].includes(location.hostname);
function disconnect(message) {
  isLive=false; previous.clear(); lastPayload=null;
  $('connection').textContent='○ Sin lectura actual de MT5'; $('connection').classList.remove('live');
  $('notice').textContent=message; $('notice').classList.add('warning');
  $('active').textContent='—'; $('pending').textContent='—';
}
async function notify(message, symbol) {
  if(!alertsEnabled || !worker || Notification.permission !== 'granted') return;
  try { await worker.showNotification('SwingSeven · Demo', {body:message+' · Riesgo pendiente de validar', tag:'s7-'+symbol, icon:new URL('./icons/icon-192.png', location.href).href}); }
  catch (_) { $('app-status').textContent='No se pudo mostrar el aviso del sistema. Revisa los cambios en el panel.'; }
}
const number = n => typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('es-CO',{maximumFractionDigits:5}) : '—';
function element(tag, text, className) {
  const node = document.createElement(tag); if (text !== undefined) node.textContent = text;
  if (className) node.className = className; return node;
}
function metric(label, value) {
  const wrap = element('div'); wrap.append(element('dt',label),element('dd',number(value))); return wrap;
}
function renderCards() {
  const fragment = document.createDocumentFragment();
  rows.forEach(row => {
    const card = element('button',undefined,'card' + (selected === row.symbol ? ' selected' : ''));
    card.type='button'; card.setAttribute('aria-pressed',String(selected===row.symbol));
    const top = element('div',undefined,'top'); top.append(element('span',displayName(row.symbol),'symbol'));
    const phase = isLive && row.ready ? row.phase : 0;
    top.append(element('span',phase===2?'Seguimiento':phase===1?'Estimada':'En espera','tag '+(phase===2?'active':phase===1?'pending':'')));
    const status = element('p', isLive ? row.status : 'Esperando datos actuales de MT5', 'status');
    const metrics = element('dl'); metrics.append(metric('Entrada',phase?row.entry:null),metric(phase===2?'Trailing':'Stop inicial',phase?row.stop:null));
    card.append(top,status,metrics); card.addEventListener('click',()=>{selected=row.symbol;renderCards();renderDetail();});
    fragment.append(card);
  });
  $('instruments').replaceChildren(fragment);
}
function renderDetail() {
  const row = rows.find(r=>r.symbol===selected);
  if(!row) return;
  const phase = isLive && row.ready ? row.phase : 0;
  $('detail-title').textContent=displayName(row.symbol)+' · '+row.symbol;
  $('detail-side').textContent=phase ? (row.side===1?'COMPRA':'VENTA') : 'SIN PLAN ACTIVO';
  $('detail-description').textContent=!isLive ? 'Esperando una lectura actual del indicador. Los niveles anteriores están ocultos.' :
    phase===2 ? 'Activación teórica observada en una vela cerrada. El trailing propuesto se aplica a la siguiente vela; no mueve el stop de MT5.' :
    phase===1 ? 'Preparación confirmada. La entrada queda estimada durante el número de velas configurado en MT5.' : row.status;
  if(isLive && row.ready && row.closed_bar) $('detail-description').textContent+=' Última vela evaluada: '+row.closed_bar+' (hora del servidor XM).';
  const levels = [['Entrada estimada',row.entry,'blue'],['Stop inicial',row.initial_stop,'red'],['Trailing siguiente vela',phase===2?row.stop:null,'orange'],['Referencia RR bruto',row.target,'']];
  $('levels').replaceChildren(...levels.map(([title,value,cls])=>{
    const n=element('div',undefined,'level');n.append(element('span',title),element('strong',number(phase?value:null),cls));return n;
  }));
  $('swap').textContent=isLive && row.ready ? `Swap largo: ${number(row.swap_long)} · corto: ${number(row.swap_short)} · modo XM: ${row.swap_mode}. Confirmar unidades, día triple y valor monetario en Especificaciones.` : 'Swaps: pendientes de lectura actual del servidor.';
}
function renderEvents() {
  if(!events.length){$('event-list').replaceChildren(element('li','Esperando nuevos cambios.','muted'));return;}
  $('event-list').replaceChildren(...events.slice().reverse().map(ev=>{
    const n=element('li',ev.message);n.append(element('time',ev.at.toLocaleString('es-CO')));return n;
  }));
}
function observeChanges(newRows) {
  newRows.filter(r=>r.ready).forEach(row=>{
    const old=previous.get(row.symbol);
    const action=SwingSignals.change(old,row);
    if(action){
      const message=displayName(row.symbol)+' · '+action;
      events.push({at:new Date(),message});
      void notify(message, row.symbol);
      events=events.slice(-100);
    }
    previous.set(row.symbol,{...row});
  });
  renderEvents();
}
async function refresh() {
  const currentGeneration=generation;
  try {
    if(!apiUrl && !localHost) throw new Error('Configura el servicio HTTPS de señales en «Conexión y alertas».');
    if(apiUrl && !readToken) throw new Error('Introduce la clave de lectura para conectar con las señales.');
    const endpoint=apiUrl ? new URL('/api/state',apiUrl) : new URL('./api/state',location.href);
    const response=await fetch(endpoint,{cache:'no-store',credentials:'omit',headers:apiUrl?{Authorization:'Bearer '+readToken}:{},signal:AbortSignal.timeout(8000)});
    if(currentGeneration!==generation) return;
    if(response.status===401) throw new Error('Clave de lectura incorrecta. Revisa «Conexión y alertas».');
    if(!response.ok) throw new Error('Estado no disponible');
    const payload=await response.json();
    if(currentGeneration!==generation) return;
    isLive=SwingSignals.fresh(payload);
    lastPayload=isLive?payload:null;
    if(!isLive) previous.clear();
    $('connection').textContent=isLive?'● MT5 conectado · '+(apiUrl?'en línea':'local'):'○ Sin lectura actual de MT5';
    $('connection').classList.toggle('live',isLive);
    $('notice').classList.toggle('warning',!isLive);
    $('notice').textContent=!isLive?(payload.message || 'MT5 está pausado o la lectura tiene más de 90 segundos. Se ocultan los niveles.'): 'Lectura activa de MT5. Todas las señales requieren validar riesgo y costes antes de operar en demo.';
    if(SwingSignals.validState(payload.state)){
      if($('timeframe').textContent!==payload.state.timeframe) previous.clear();
      rows=payload.state.instruments;
      $('timeframe').textContent=payload.state.timeframe;
      $('updated').textContent=new Date(payload.received_utc).toLocaleTimeString('es-CO');
      if(isLive) observeChanges(rows); else previous.clear();
    }
    $('active').textContent=isLive?String(rows.filter(r=>r.ready && r.phase===2).length):'—';
    $('pending').textContent=isLive?String(rows.filter(r=>r.ready && r.phase===1).length):'—';
  } catch(error) {
    if(currentGeneration!==generation) return;
    disconnect(error.name==='TimeoutError' || error instanceof TypeError ? 'No se pudo actualizar. Comprueba Internet y que el puente de MT5 siga encendido. Los niveles están ocultos.' : error.message);
  }
  if(!rows.length) rows=names.map(symbol=>({symbol,phase:0,ready:false,status:'Esperando MT5'}));
  if(!selected || !rows.some(r=>r.symbol===selected)) selected=rows[0].symbol;
  renderCards();renderDetail();
}
$('clear-events').addEventListener('click',()=>{events=[];renderEvents();});
$('connection-form').addEventListener('submit',event=>{
  event.preventDefault();
  try {
    const url=new URL($('api-url').value);
    if(url.protocol!=='https:' || url.username || url.password || url.search || url.hash || url.pathname!=='/') throw new Error('Usa la URL base HTTPS del servicio, sin rutas ni claves.');
    apiUrl=url.origin; readToken=$('read-token').value.trim();
    generation++; disconnect('Conectando al servicio…');
    try { localStorage.setItem('s7-api',apiUrl); sessionStorage.setItem('s7-read-token',readToken); } catch (_) {}
    void refresh();
  } catch(error) { $('app-status').textContent=error.message; }
});
function resetConnection() {
  generation++; apiUrl=''; readToken=''; $('api-url').value=''; $('read-token').value='';
  try { localStorage.removeItem('s7-api'); sessionStorage.removeItem('s7-read-token'); } catch (_) {}
  disconnect('Conexión borrada.'); void refresh();
}
$('local-mode').addEventListener('click',resetConnection);
$('forget-connection').addEventListener('click',resetConnection);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('install-app').hidden=false;});
$('install-app').addEventListener('click',async()=>{
  if(!installPrompt) return;
  await installPrompt.prompt(); installPrompt=null; $('install-app').hidden=true;
});
window.addEventListener('appinstalled',()=>{$('install-app').hidden=true;$('app-status').textContent='SwingSeven instalado.';});
if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(registration=>{worker=registration;}).catch(()=>{$('app-status').textContent='No se pudo preparar la instalación. Usa HTTPS o localhost.';});
}
$('enable-alerts').addEventListener('click',async()=>{
  if(alertsEnabled) {alertsEnabled=false;$('enable-alerts').textContent='Activar avisos';return;}
  if(!('Notification' in window) || !worker) {$('app-status').textContent='Avisos no disponibles. Revisa permisos y usa Chrome con HTTPS.';return;}
  try {
    alertsEnabled=await Notification.requestPermission()==='granted';
    $('enable-alerts').textContent=alertsEnabled?'Desactivar avisos':'Activar avisos';
    $('app-status').textContent=alertsEnabled?'Avisos activos durante esta sesión con la aplicación abierta.':'Permiso de avisos no concedido.';
  } catch (_) { $('app-status').textContent='No se pudo activar el permiso de avisos.'; }
});
// Un reloj independiente oculta niveles aunque la petición de red esté bloqueada.
setInterval(()=>{
  if(isLive && !SwingSignals.fresh(lastPayload)) {disconnect('La lectura caducó. Esperando datos actuales de MT5.');renderCards();renderDetail();}
},1000);
let refreshing=false;
async function poll() {if(refreshing) return;refreshing=true;try {await refresh();} finally {refreshing=false;}}
window.addEventListener('offline',()=>{disconnect('Sin Internet. Los niveles están ocultos hasta recuperar datos actuales.');renderCards();renderDetail();});
window.addEventListener('online',()=>void poll());
document.addEventListener('visibilitychange',()=>{if(!document.hidden) {if(isLive && !SwingSignals.fresh(lastPayload)) {disconnect('Actualizando datos…');renderCards();renderDetail();}void poll();}});
void poll(); setInterval(poll,5000);
