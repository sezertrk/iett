import lines from './lines.json' with {type:'json'};
// Parent routes with at least one Esenyurt stop in İBB GetDurak_json (2026-12-19).
export const fixed=["142A","146","142","142B","HT29","ES1","142ES","ES4","429A","ES2","144A","ES3","76D","142E","147","146F","142T","HS2","144","HT18","418","144H","144M","146A","34G","34C","34BZ","34B","142F","MK15","MR51","E-59","144B","142K","HT48","76G","76BA","401","303A","145M","144K","E-58","E-57","76TM","76","448","401T","400A","145T","BM6","BM5","458","BM7","146T","145","BM8","BM4","HT19","76GM"];
const priority=['146','142','142A'];
const district=fixed.filter(code=>!priority.includes(code));
const rest=lines.filter(c=>!fixed.includes(c));
const rotating=141-fixed.length;
export function plan(minute){
  const other=Array.from({length:rotating},(_,i)=>rest[(minute*rotating+i)%rest.length]);
  // Each parallel group starts with the district, even if the provider cuts a scan short.
  // Probe the three requested lines independently, without additional subrequests.
  return priority.flatMap((first,i)=>{
    const group=[first,...district.slice(i*19,i*19+19)];
    return group.concat(other.splice(0,47-group.length));
  });
}
export function partition(cron){
  if(cron==='* * * * *')return 0;
  return ['*/2 * * * *','1-59/2 * * * *'].includes(cron)?1:2;
}
const schema='CREATE TABLE IF NOT EXISTS scans (minute INTEGER PRIMARY KEY, payload TEXT NOT NULL)';
export function stampWithZone(stamp){
  return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(stamp)?stamp.replace(' ','T')+'+03:00':stamp;
}
async function queryLine(code,timeout=6000){
  const base='https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx';
  const method='GetHatOtoKonum_json';
  const body='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetHatOtoKonum_json xmlns="http://tempuri.org/"><HatKodu>'+code+'</HatKodu></GetHatOtoKonum_json></soap:Body></soap:Envelope>';
  const res=await fetch(base,{method:'POST',signal:AbortSignal.timeout(timeout),headers:{'Content-Type':'text/xml; charset=utf-8','SOAPAction':'"http://tempuri.org/'+method+'"'},body});
  if(res.status===429)throw Error('429');
  if(!res.ok)throw Error(String(res.status));
  const xml=await res.text(),text=xml.match(/<GetHatOtoKonum_jsonResult>([\s\S]*?)<\/GetHatOtoKonum_jsonResult>/)?.[1];
  if(!text)throw Error('İBB yanıtı boş');
  const rows=JSON.parse(text.replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>'));
  return rows.filter(r=>r.kapino&&r.guzergahkodu?.startsWith(code+'_')).map(r=>[r.kapino,r.guzergahkodu,r.son_konum_zamani,r.enlem,r.boylam,r.yakinDurakKodu]);
}
async function alternate(code){
  const res=await fetch('https://iettapi.pcislocked.net/v1/routes/'+encodeURIComponent(code)+'/buses',{signal:AbortSignal.timeout(4500),headers:{Accept:'application/json'}});
  if(!res.ok)throw Error(String(res.status));
  const data=await res.json();
  return data.filter(r=>r.route_code===code).map(r=>[r.kapino,null,stampWithZone(r.last_seen),r.latitude,r.longitude,null,r.stop_sequence,r.direction_letter]);
}
// Three partitions commit independently. D1 merges them atomically even when
// cron events arrive out of order. An unfinished minute is released after 90s.
const mergeScan = `INSERT INTO scans(minute,payload) VALUES (?,?)
 ON CONFLICT(minute) DO UPDATE SET payload=json_set(
 json_patch(scans.payload,excluded.payload),
 '$.mask',json_extract(scans.payload,'$.mask') | json_extract(excluded.payload,'$.mask'),
 '$.progress',json(CASE WHEN (json_extract(scans.payload,'$.mask') | json_extract(excluded.payload,'$.mask'))=7 THEN 'false' ELSE 'true' END),
 '$.elapsed',max(coalesce(json_extract(scans.payload,'$.elapsed'),0),json_extract(excluded.payload,'$.elapsed')),
 '$.retries',coalesce(json_extract(scans.payload,'$.retries'),0)+json_extract(excluded.payload,'$.retries'))
 WHERE json_extract(scans.payload,'$.progress')=1 AND (json_extract(scans.payload,'$.mask') & json_extract(excluded.payload,'$.mask'))=0`;
export async function scan(db,minute,group=0){
  const list=plan(minute).slice(group*47,group*47+47);
  const started=Date.now(), rows={}, errors={},retry=[];
  let limited=false,retries=0,source='ibb',calls=0;
  const failures=[];
  async function get(code,probe=false){
    if(calls>=48 || Date.now()-started>=47000)throw Error('budget');
    calls++;
    return source==='ibb'?queryLine(code,probe?18000:6000):alternate(code);
  }
  for(const provider of ['ibb','alternate']){
    source=provider;
    try{
      rows[list[0]]=await get(list[0],true);list.shift();break;
    }catch(e){
      failures.push(provider+' '+(e.name==='TimeoutError'?'timeout':e.message.slice(0,60)));
      if(provider==='alternate'){
        errors[list[0]]=e.message==='429'?'429':failures.join(' / ');
        limited=true;
      }
    }
  }
  async function lookup(code,again=false){
    try{
      rows[code]=await get(code);
      delete errors[code];
    }catch(e){
      errors[code]=e.message;
      if(['403','401','429','budget'].includes(e.message))limited=true;
      else if(!again && !/^4[0-9]{2}$/.test(e.message))retry.push(code);
    }
  }
  async function run(){
    while(!limited && list.length && Date.now()-started<47000 && calls<48)await lookup(list.shift());
  }
  await Promise.all(Array.from({length:4},run));
  while(!limited && retry.length && calls<48 && retries<1){
    retries++;await lookup(retry.shift(),true);
  }
  const payload=JSON.stringify({minute,group,usage:{[group]:{calls,failures,source,ms:Date.now()-started}}, mask:1<<group,rows,errors,retries,source,target:141,elapsed:Date.now()-started,progress:true});
  const saved=await db.batch([db.prepare(schema),db.prepare('DELETE FROM scans WHERE minute<=?').bind(minute-1440),
    db.prepare(mergeScan).bind(minute,payload)]);
  if(db.batch && saved?.[0]?.meta)await meter(db,saved,calls,1);
}
const quotaSchema='CREATE TABLE IF NOT EXISTS counters(day INTEGER PRIMARY KEY, started INTEGER, inv INTEGER, reads INTEGER, writes INTEGER, outbound INTEGER, scans INTEGER)';
async function meter(db,results,calls=0,cron=0){
  const day=Math.floor(Date.now()/86400000);
  const reads=results.reduce((n,r)=>n+(r?.meta?.rows_read||0),0);
  const writes=results.reduce((n,r)=>n+(r?.meta?.rows_written||0),0);
  await db.batch([db.prepare(quotaSchema),db.prepare(`INSERT INTO counters VALUES(?,?,1,?,?,?,?)
    ON CONFLICT(day) DO UPDATE SET inv=inv+1,reads=reads+excluded.reads,writes=writes+excluded.writes,
    outbound=outbound+excluded.outbound,scans=scans+excluded.scans`).bind(day,Date.now(),reads,writes+1,calls,cron)]);
}
const reportSchema='CREATE TABLE IF NOT EXISTS drive (id INTEGER PRIMARY KEY, minute INTEGER, state TEXT, fixes INTEGER)';
// Only fresh, signed observations from the owner's backup collector are accepted.
async function rescue(request,db){
  if(request.method!=='POST')return new Response('POST only',{status:405});
  if(Number(request.headers.get('content-length')||0)>250000)return new Response(null,{status:413});
  const signature=request.headers.get('X-Collector-Signature')||'';
  if(!/^[A-Za-z0-9+/]{342}==$/.test(signature))return new Response(null,{status:401});
  const bytes=await request.arrayBuffer();
  if(bytes.byteLength>250000)return new Response(null,{status:413});
  const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const algorithm='RSASSA-PKCS1-v1_5';
  const key=await crypto.subtle.importKey('spki',decode('MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvIPV1sbu6IqAzd8cSg61x1brCuTaeS2A1uixsfMf07zxR0cfdua+Y6+PDaFUSNBqro2+KPnFHwyQT0TlMPDstv7BoIYzKNf0M/mUi2cE9/BOcqnpZs3tkM7GhOew0ganxKGQ1EzKQhx9VLxeb10jT5jDPfYX1ApqdRimvXuIiOA1vccQesek5l82ikgs+p7IVusifBvTbHxgx7K2mp+PdOuDvf0UAfNwl3lKybDVd0DBh5UemXJCesI3m2jgexMyk7lATXReZlFlkipUH2MCF/hcGIiw09WkZ1kt691elnk/e1Ak4IKSOAqDPgFa2TKmuGtjnLyLhJSuh3DiwCiBQwIDAQAB'),{name:algorithm,hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify(algorithm,key,decode(signature),bytes))return new Response(null,{status:403});
  let message;
  try {message=JSON.parse(new TextDecoder().decode(bytes))}catch{return new Response(null,{status:400})}
  const {minute,rows,source='ibb',report}=message||{};
  const keys=Object.keys(rows||{}),now=Math.floor(Date.now()/60000);
  const validReport=report && ['saved','empty','failed','unreachable'].includes(report.state) &&
    Number.isInteger(report.fixes)&&report.fixes>=0&&report.fixes<=20000;
  if(!Number.isInteger(minute)||minute<now-1||minute>now||(!keys.length&&!validReport)||keys.length>10||
    !['ibb','alternate'].includes(source)||!keys.every(c=>lines.includes(c)&&Array.isArray(rows[c])&&
    rows[c].every(r=>Array.isArray(r)&&(source==='ibb'?r.length===6&&String(r[1]).startsWith(c+'_'):
      r.length===8&&r[1]===null&&['D','G'].includes(r[7])))))
    return new Response(null,{status:400});
  const payload=JSON.stringify({minute,source,backup:true,target:[8,9,10].includes(message.target)?message.target:9,rows,errors:{},retries:0,progress:false});
  const stmts=[db.prepare(schema)];
  if(keys.length)stmts.push(db.prepare(`INSERT INTO scans VALUES (?,?)
    ON CONFLICT(minute) DO UPDATE SET payload=excluded.payload
    WHERE json_extract(scans.payload,'$.rows')='{}'`).bind(minute,payload));
  if(validReport)stmts.push(db.prepare(reportSchema),db.prepare(`INSERT INTO drive VALUES (1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET minute=excluded.minute,state=excluded.state,fixes=excluded.fixes
    WHERE excluded.minute>=drive.minute`).bind(minute,report.state,report.fixes));
  const result=await db.batch(stmts);
  await meter(db,result);
  return Response.json({minute,saved:keys.length>0&&result[1].meta.changes===1});
}

export default {
  async scheduled(event,env){await scan(env.DB,Math.floor(event.scheduledTime/60000),partition(event.cron))},
  async fetch(request,env,ctx){
    const u=new URL(request.url);
    if(u.pathname==='/backup')return rescue(request,env.DB);
    if(request.method!=='GET'||!['/','/status','/scans'].includes(u.pathname))return new Response('Not found',{status:404});
    const db=env.DB;
    const meta=await db.batch([db.prepare(schema),db.prepare(quotaSchema)]);
    function count(results){if(ctx?.waitUntil)ctx.waitUntil(meter(db,meta.concat(results)).catch(()=>{}))}

    const headers={'Access-Control-Allow-Origin':'https://sezertrk.github.io','Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=20'};
    if(u.pathname!=='/scans'){
      const [,drive,latest,usage]=await db.batch([db.prepare(reportSchema),db.prepare('SELECT minute,state,fixes FROM drive WHERE id=1'),db.prepare('SELECT payload FROM scans ORDER BY minute DESC LIMIT 1'),db.prepare('SELECT * FROM counters WHERE day=?').bind(Math.floor(Date.now()/86400000))]);
      const item=latest.results[0];
      if(!item)return Response.json({durum:'İlk tarama bekleniyor'});
      const x=JSON.parse(item.payload);
      const fresh=new Set(),all=new Set();
      const priorityStatus=Object.fromEntries(priority.map(code=>[code,null]));
      for(const [code,observations] of Object.entries(x.rows)){
        const tracked=priority.includes(code)?new Set():null;
        for(const [id,,stamp] of observations){
          all.add(id);
          let gps=Date.parse(stampWithZone(stamp));
          const ref=x.minute*60000+30000;
          if(x.source==='alternate' && /[+]0000$/.test(stamp))gps-=10800000;
          if(gps>=ref-300000 && gps<=ref+30000){fresh.add(id);tracked?.add(id)}
        }
        if(tracked)priorityStatus[code]={fresh:tracked.size,reported:observations.length};
      }
      const coverageResult=await env.DB.prepare(`SELECT count(DISTINCT CASE WHEN s.minute>=? THEN j.key END) AS six,count(DISTINCT j.key) AS n FROM scans s,
        json_each(s.payload,'$.rows') j WHERE s.minute BETWEEN ? AND ?`).bind(x.minute-5,x.minute-9,x.minute).all();
      const coverage=coverageResult.results[0];
      count([drive,latest,usage,coverageResult]);
      const stats={priorityStatus,drive:drive.results[0]||null,today:usage.results[0]||null,bytes:usage.meta?.size_after,groups:x.usage||{},mask:x.mask,errors:Object.values(x.errors).slice(0,3)};
      return Response.json({stats,esenyurtYanit:fixed.filter(c=>Object.hasOwn(x.rows,c)).length,esenyurtHat:fixed.length,son6DakikaHat:coverage.six,son10DakikaHat:coverage.n,taramaAnindaGuncelGPS:fresh.size,eskiVeyaGecersizGPS:all.size-fresh.size,tekrar:x.retries||0,kaynak:x.source,hedef:x.target||fixed.length+rotating,turDakika:x.backup?null:Math.ceil(rest.length/rotating),sureSn:x.elapsed?Math.round(x.elapsed/1000):null,durum:x.backup?'Yedek tarama':x.progress?(Date.now()-x.minute*60000>90000?'Eksik tur':'Diğer gruplar bekleniyor'):Object.values(x.errors).includes('429')?'Servis sınırı':!Object.keys(x.rows).length?'Veri kaynağına erişilemiyor':Object.keys(x.rows).length<x.target?'Eksik tur':'Tur tamamlandı',zaman:new Date(x.minute*60000).toISOString(),yanit:Object.keys(x.rows).length,hata:Object.keys(x.errors).length,arac:Object.values(x.rows).reduce((n,a)=>n+a.length,0)},{headers});
    }
    if(u.searchParams.has('before')){
      const before=Number(u.searchParams.get('before'));
      if(!Number.isSafeInteger(before))return new Response('Invalid minute',{status:400});
      const history=await db.prepare('SELECT payload FROM scans WHERE minute<? AND minute>=? ORDER BY minute DESC LIMIT 60').bind(before,Math.floor(Date.now()/60000)-1439).all();
      count([history]);
      return new Response('['+history.results.map(x=>x.payload).reverse().join(',')+']',{headers});
    }
    const after=Number(u.searchParams.get('after')||Math.floor(Date.now()/60000)-11);
    if(!Number.isSafeInteger(after))return new Response('Invalid minute',{status:400});
    const result=await env.DB.prepare('SELECT payload FROM scans WHERE minute>? AND (COALESCE(json_extract(payload, \'$.progress\'),0)=0 OR minute*60000+90000<=?) ORDER BY minute LIMIT 15').bind(after,Date.now()).all();
    count([result]);return new Response('['+result.results.map(x=>x.payload).join(',')+']',{headers});
  }
};
