import lines from './lines.json' with {type:'json'};
const fixed=['142A','142','142B','146'];
const rest=lines.filter(c=>!fixed.includes(c));
const rotating=41;
export function plan(minute){
  return fixed.concat(Array.from({length:rotating},(_,i)=>rest[(minute*rotating+i)%rest.length]));
}
const schema='CREATE TABLE IF NOT EXISTS scans (minute INTEGER PRIMARY KEY, payload TEXT NOT NULL)';
async function read(code){
  const res=await fetch('https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx',{
    method:'POST',headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:'"http://tempuri.org/GetHatOtoKonum_json"'},
    body:'<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetHatOtoKonum_json xmlns="http://tempuri.org/"><HatKodu>'+code+'</HatKodu></GetHatOtoKonum_json></soap:Body></soap:Envelope>',
    signal:AbortSignal.timeout(4400)
  });
  if(!res.ok)throw Error(String(res.status));
  const xml=await res.text();
  const raw=xml.split('<GetHatOtoKonum_jsonResult>')[1]?.split('</GetHatOtoKonum_jsonResult>')[0];
  if(!raw)throw Error('XML');
  const data=JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&amp;','&'));
  return data.map(r=>[r.kapino,r.guzergahkodu,r.son_konum_zamani,r.enlem,r.boylam,r.yakinDurakKodu]);
}
async function alternate(code){
  const res=await fetch('https://iettapi.pcislocked.net/v1/routes/'+encodeURIComponent(code)+'/buses',{signal:AbortSignal.timeout(4500),headers:{Accept:'application/json'}});
  if(!res.ok)throw Error(String(res.status));
  const data=await res.json();
  return data.filter(r=>r.route_code===code).map(r=>[r.kapino,null,r.last_seen,r.latitude,r.longitude,null,r.stop_sequence,r.direction_letter]);
}
export async function scan(db,minute){
  const list=plan(minute),rows={},errors={};
  await db.batch([db.prepare(schema),db.prepare('DELETE FROM scans WHERE minute<=?').bind(minute-1440),
    db.prepare('INSERT OR IGNORE INTO scans VALUES (?,?)').bind(minute,JSON.stringify({minute,rows,errors,progress:true}))]);
  let source='ibb';
  const started=Date.now();
  try{rows[list[0]]=await read(list[0]);list.shift()}
  catch{source='alternate'}
  while(list.length){
    const group=list.splice(0,6);
    await Promise.all(group.map(async code=>{
      try{rows[code]=await (source==="ibb"?read:alternate)(code)}
      catch(e){errors[code]=e.message}
    }));
    const limited=Object.values(errors).includes('429');
    if(!limited && list.length && list.length!==15)continue;
    await db.prepare('UPDATE scans SET payload=? WHERE minute=?').bind(JSON.stringify({minute,rows,errors,source,target:fixed.length+rotating,elapsed:Date.now()-started,progress:!!list.length&&!limited}),minute).run();
    if(limited)break;
  }
}
export default {
  async scheduled(event,env){await scan(env.DB,Math.floor(event.scheduledTime/60000))},
  async fetch(request,env){
    const u=new URL(request.url);
    if(request.method!=='GET'||!['/','/status','/scans'].includes(u.pathname))return new Response('Not found',{status:404});
    await env.DB.prepare(schema).run();
    const headers={'Access-Control-Allow-Origin':'https://sezertrk.github.io','Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=20'};
    if(u.pathname!=='/scans'){
      const item=await env.DB.prepare('SELECT payload FROM scans ORDER BY minute DESC LIMIT 1').first();
      if(!item)return Response.json({durum:'İlk tarama bekleniyor'});
      const x=JSON.parse(item.payload);
      return Response.json({kaynak:x.source,hedef:x.target||fixed.length+rotating,turDakika:Math.ceil(rest.length/rotating),sureSn:x.elapsed?Math.round(x.elapsed/1000):null,durum:x.progress?'Tarama başladı':Object.values(x.errors).includes('429')?'Servis sınırı':'Tur tamamlandı',zaman:new Date(x.minute*60000).toISOString(),yanit:Object.keys(x.rows).length,hata:Object.keys(x.errors).length,arac:Object.values(x.rows).reduce((n,a)=>n+a.length,0)});
    }
    const after=Number(u.searchParams.get('after')||Math.floor(Date.now()/60000)-11);
    if(!Number.isSafeInteger(after))return new Response('Invalid minute',{status:400});
    const result=await env.DB.prepare('SELECT payload FROM scans WHERE minute>? AND COALESCE(json_extract(payload, \'$.progress\'),0)=0 ORDER BY minute LIMIT 15').bind(after).all();
    return new Response('['+result.results.map(x=>x.payload).join(',')+']',{headers});
  }
};
