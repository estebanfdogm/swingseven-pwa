import '../static/signal-state.js';

const fields = ['symbol','ready','status','closed_bar','trend','phase','side','entry','initial_stop','stop','target','fill','swap_long','swap_short','swap_mode'];
export function publicState(state) {
  if(!globalThis.SwingSignals.validState(state)) throw new Error('Estado demo no válido');
  const age=Date.now()/1000-state.updated_utc;
  if(age < -30 || age >= 90) throw new Error('Lectura caducada');
  return {version:1,demo:true,timeframe:state.timeframe,updated_utc:state.updated_utc,risk_budget_usd:0.5,sizing_validated:false,
    instruments:state.instruments.map(row => Object.fromEntries(fields.filter(key => key in row).map(key => [key,row[key]])))};
}
const json = (data,status=200,headers={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function limitedJson(request) {
  const reader=request.body?.getReader();
  if(!reader) throw new Error('Sin estado');
  let size=0; const chunks=[];
  for(;;) {const {done,value}=await reader.read();if(done) break;size+=value.length;if(size>32768) {await reader.cancel();throw new Error('Estado demasiado grande');}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks) {bytes.set(part,offset);offset+=part.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
export default {
  async fetch(request,env) {
    const origin=request.headers.get('Origin');
    if(origin && origin !== env.ALLOWED_ORIGIN) return json({message:'Origen no autorizado'},403);
    const cors=origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{};
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'}});
    const path=new URL(request.url).pathname;
    const read=request.method==='GET' && path==='/api/state';
    const write=request.method==='POST' && path==='/api/state';
    if(!read && !write) return json({message:'Ruta no disponible'},404,cors);
    const secret=read?env.READ_TOKEN:env.WRITE_TOKEN;
    if(!secret || secret.length<32 || env.READ_TOKEN===env.WRITE_TOKEN) return json({message:'Servicio pendiente de configuración'},503,cors);
    if(request.headers.get('Authorization') !== 'Bearer '+secret) return json({message:'No autorizado'},401,cors);
    try {
      const room=env.STATE.getByName('swingseven-demo');
      let internal=new Request('https://state/api/state');
      if(write) {
        const state=publicState(await limitedJson(request));
        internal=new Request('https://state/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(state)});
      }
      const response=await room.fetch(internal);
      return new Response(response.body,{status:response.status,headers:{...Object.fromEntries(response.headers),...cors}});
    } catch (_) {return json({message:'No se pudo validar o guardar el estado demo'},400,cors);}
  }
};
// Almacenamiento consistente: no se usa caché eventual para lecturas de señales.
export class SignalRoom {
  constructor(ctx) {this.ctx=ctx;}
  async fetch(request) {
    if(request.method==='POST') {
      const state=publicState(await request.json());
      await this.ctx.storage.put('latest',{state,received_utc:new Date().toISOString()});
      return json({accepted:true});
    }
    const latest=await this.ctx.storage.get('latest');
    if(!latest) return json({connected:false,stale:true,message:'Esperando el puente de MT5.'});
    const age=Math.max((Date.now()-Date.parse(latest.received_utc))/1000,Date.now()/1000-latest.state.updated_utc);
    const connected=age>=-30 && age<90;
    return json({...latest,connected,stale:!connected,age_seconds:Math.max(0,Math.round(age)),message:connected?undefined:'La lectura de MT5 caducó. Los niveles están ocultos.'});
  }
}
