import test from 'node:test';
import assert from 'node:assert/strict';
import api, {SignalRoom, publicState} from './worker.mjs';
const state = () => ({version:1,demo:true,timeframe:'H4',updated_utc:Date.now()/1000,
  instruments:globalThis.SwingSignals.symbols.map(symbol=>({symbol,phase:0,ready:true,status:'Esperando',closed_bar:'2026.01.01 12:00'}))});
function fixture() {
  const store=new Map();
  const room=new SignalRoom({storage:{get:async key=>store.get(key),put:async(key,value)=>store.set(key,value)}});
  const env={READ_TOKEN:'r'.repeat(40),WRITE_TOKEN:'w'.repeat(40),ALLOWED_ORIGIN:'https://example.github.io',STATE:{getByName:()=>room}};
  return {env,store};
}
const request=(method,token,body,origin='https://example.github.io')=>new Request('https://api.example/api/state',{
  method,headers:{Authorization:'Bearer '+token,Origin:origin},...(body?{body:JSON.stringify(body)}:{})});
test('solo demo, siete símbolos únicos y precios finitos',()=>{
  assert.equal(publicState(state()).instruments.length,7);
  for(const mutate of [s=>s.demo=false,s=>s.updated_utc-=100,s=>s.instruments[0].symbol='INVALID',s=>s.instruments[0]=s.instruments[1],s=>{s.instruments[0].phase=1;s.instruments[0].entry=NaN;}]) {
    const s=state(); mutate(s); assert.throws(()=>publicState(s));
  }
});
test('separa claves de lectura y escritura; bloquea origen ajeno y rutas de órdenes',async()=>{
  const {env}=fixture();
  assert.equal((await api.fetch(request('GET',env.WRITE_TOKEN),env)).status,401);
  assert.equal((await api.fetch(request('POST',env.READ_TOKEN,state()),env)).status,401);
  assert.equal((await api.fetch(request('GET',env.READ_TOKEN,null,'https://evil.example'),env)).status,403);
  assert.equal((await api.fetch(new Request('https://api.example/api/order'),env)).status,404);
  assert.equal((await api.fetch(request('GET',env.READ_TOKEN),{...env,WRITE_TOKEN:env.READ_TOKEN})).status,503);
});
test('publica sin datos privados, no cachea y caduca aunque el puente deje de enviar',async()=>{
  const {env,store}=fixture();const s=state();s.login=12345;s.instruments[0].password='private';
  assert.equal((await api.fetch(request('POST',env.WRITE_TOKEN,s),env)).status,200);
  let response=await api.fetch(request('GET',env.READ_TOKEN),env);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),env.ALLOWED_ORIGIN);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  let payload=await response.json();assert.equal(payload.connected,true);assert.ok(!JSON.stringify(payload).includes('private'));assert.ok(!('login' in payload.state));
  store.get('latest').state.updated_utc-=100;
  payload=await (await api.fetch(request('GET',env.READ_TOKEN),env)).json();
  assert.equal(payload.connected,false);assert.equal(globalThis.SwingSignals.fresh(payload),false);
});
test('rechaza cuerpos malformados y excesivos sin sustituir la última lectura',async()=>{
  const {env,store}=fixture();
  const req=new Request('https://api.example/api/state',{method:'POST',headers:{Authorization:'Bearer '+env.WRITE_TOKEN},body:'x'.repeat(32769)});
  assert.equal((await api.fetch(req,env)).status,400);assert.equal(store.size,0);
});
test('cliente: caducidad original, cuenta real, reloj futuro y cambios de vela',()=>{
  const s=state(), payload={connected:true,state:s,received_utc:new Date().toISOString()};
  assert.equal(globalThis.SwingSignals.fresh(payload),true);
  s.updated_utc-=100;assert.equal(globalThis.SwingSignals.fresh(payload),false);
  s.updated_utc=Date.now()/1000+60;assert.equal(globalThis.SwingSignals.fresh(payload),false);
  s.updated_utc=Date.now()/1000;s.demo=false;assert.equal(globalThis.SwingSignals.fresh(payload),false);
  const old={phase:1,entry:10,stop:9,closed_bar:'a'}, row={...old,phase:2,closed_bar:'b'};
  assert.equal(globalThis.SwingSignals.change(old,row),'Activación teórica observada');
  assert.equal(globalThis.SwingSignals.change(row,row),null);
  assert.equal(globalThis.SwingSignals.change(null,row),null);
});
