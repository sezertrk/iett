const soap='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetFiloAracKonum_json xmlns="http://tempuri.org/"/></soap:Body></soap:Envelope>';
const schema='CREATE TABLE IF NOT EXISTS fleet_state(id INTEGER PRIMARY KEY,attempt INTEGER,ok INTEGER,reason TEXT,payload TEXT)';
export async function collect(db){
 await db.prepare(schema).run();
 const now=Date.now();
 const r=await db.prepare("INSERT INTO fleet_state(id,attempt,reason) VALUES(1,?,'Sorgulanıyor') ON CONFLICT(id) DO UPDATE SET attempt=excluded.attempt,reason=excluded.reason WHERE fleet_state.attempt < excluded.attempt-55000 AND (fleet_state.reason='OK' OR fleet_state.reason LIKE 'Invalid redirect%' OR fleet_state.attempt < excluded.attempt-3600000)").bind(now).run();
 if(!r.meta.changes)return;
 try{
  const response=await fetch('https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx',{method:'POST',headers:{'Content-Type':'text/xml; charset=utf-8','SOAPAction':'"http://tempuri.org/GetFiloAracKonum_json"'},body:soap,redirect:'manual',signal:AbortSignal.timeout(24000)});
  if(!response.ok)throw Error('HTTP '+response.status);
  const xml=await response.text();
  const raw=xml.split('<GetFiloAracKonum_jsonResult>')[1]?.split('</GetFiloAracKonum_jsonResult>')[0];
  if(!raw||!raw.includes('KapiNo'))throw Error('Geçersiz yanıt');
  const data=JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&amp;','&'));
  const payload=JSON.stringify(data.map(v=>[v.KapiNo,v.Saat,v.Enlem,v.Boylam]));
  await db.prepare("UPDATE fleet_state SET ok=?,payload=?,reason='OK' WHERE id=1").bind(Date.now(),payload).run();
 }catch(e){await db.prepare("UPDATE fleet_state SET reason=? WHERE id=1").bind(String(e.message).slice(0,100)).run()}
}
export default {
 async scheduled(event,env){await collect(env.DB)},
 async fetch(request,env,ctx){
 const path=new URL(request.url).pathname;
 if(path==='/backup'||path==='/scans')return new Response(null,{status:410});
 if(path==='/status'||path==='/fleet'){
 const headers={'Access-Control-Allow-Origin':'https://sezertrk.github.io','Cache-Control':'no-store'};
 const row=await env.DB.prepare('SELECT attempt,ok,reason'+(path==='/fleet'?',payload':'')+' FROM fleet_state WHERE id=1').first().catch(()=>null);
 if(path==="/fleet" && row?.reason?.startsWith("Invalid redirect"))ctx.waitUntil(collect(env.DB));
 return Response.json(row||{reason:'Bekleniyor'},{headers});
 }
 return env.ASSETS.fetch(request);
 }
};
