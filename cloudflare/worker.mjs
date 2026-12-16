import lines from './lines.json' with {type:'json'};
const fixed=['142A','142','142B','146'];
const rest=lines.filter(c=>!fixed.includes(c));
const rotating=86;
export function plan(minute){
  // A single partition still covers every route if its partner misses a trigger.
  // In ten minutes the first covers offsets 0..409, the second 410..823.
  const slice=(start,n)=>Array.from({length:n},(_,i)=>rest[(minute*41+start+i)%rest.length]);
  return fixed.concat(slice(0,41),slice(410,45));
}
const schema='CREATE TABLE IF NOT EXISTS scans (minute INTEGER PRIMARY KEY, payload TEXT NOT NULL)';
export function stampWithZone(stamp){
  return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(stamp)?stamp.replace(' ','T')+'+03:00':stamp;
}
async function alternate(code){
  const res=await fetch('https://iettapi.pcislocked.net/v1/routes/'+encodeURIComponent(code)+'/buses',{signal:AbortSignal.timeout(4500),headers:{Accept:'application/json'}});
  if(!res.ok)throw Error(String(res.status));
  const data=await res.json();
  return data.filter(r=>r.route_code===code).map(r=>[r.kapino,null,stampWithZone(r.last_seen),r.latitude,r.longitude,null,r.stop_sequence,r.direction_letter]);
}
// Both partitions commit independently. D1 merges them atomically even when
// cron events arrive out of order. An unfinished minute is released after 90s.
const mergeScan = `INSERT INTO scans(minute,payload) VALUES (?,?)
 ON CONFLICT(minute) DO UPDATE SET payload=json_set(
 json_patch(scans.payload,excluded.payload),
 '$.progress',json('false'),
 '$.elapsed',max(coalesce(json_extract(scans.payload,'$.elapsed'),0),json_extract(excluded.payload,'$.elapsed')),
 '$.retries',coalesce(json_extract(scans.payload,'$.retries'),0)+json_extract(excluded.payload,'$.retries'))
 WHERE json_extract(scans.payload,'$.progress')=1 AND json_extract(scans.payload,'$.group')!=json_extract(excluded.payload,'$.group')`;
export async function scan(db,minute,group=0){
  const list=plan(minute).slice(group*45,group*45+45);
  const started=Date.now(), rows={}, errors={},retry=[];
  let limited=false,retries=0;
  async function lookup(code,again=false){
    try{
      rows[code]=await alternate(code);
      delete errors[code];
    }catch(e){
      errors[code]=e.message;
      if(e.message==='429')limited=true;
      else if(!again && !/^4[0-9]{2}$/.test(e.message))retry.push(code);
    }
  }
  async function run(){
    while(!limited && list.length)await lookup(list.shift());
  }
  await Promise.all(Array.from({length:4},run));
  while(!limited && retry.length && retries<2){
    retries++;await lookup(retry.shift(),true);
  }
  const payload=JSON.stringify({minute,group,rows,errors,retries,source:'alternate',target:90,elapsed:Date.now()-started,progress:true});
  await db.batch([db.prepare(schema),db.prepare('DELETE FROM scans WHERE minute<=?').bind(minute-1440),
    db.prepare(mergeScan).bind(minute,payload)]);
}
export default {
  async scheduled(event,env){await scan(env.DB,Math.floor(event.scheduledTime/60000),event.cron==='* * * * *'?0:1)},
  async fetch(request,env){
    const u=new URL(request.url);
    if(request.method!=='GET'||!['/','/status','/scans'].includes(u.pathname))return new Response('Not found',{status:404});
    await env.DB.prepare(schema).run();
    const headers={'Access-Control-Allow-Origin':'https://sezertrk.github.io','Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=20'};
    if(u.pathname!=='/scans'){
      const item=await env.DB.prepare('SELECT payload FROM scans ORDER BY minute DESC LIMIT 1').first();
      if(!item)return Response.json({durum:'İlk tarama bekleniyor'});
      const x=JSON.parse(item.payload);
      const fresh=new Set(),all=new Set();
      for(const observations of Object.values(x.rows)){
        for(const [id,,stamp] of observations){
          all.add(id);
          let gps=Date.parse(stampWithZone(stamp));
          const ref=x.minute*60000+30000;
          if(gps>ref+60000 && /[+]0000$/.test(stamp))gps-=10800000;
          if(gps>=ref-300000 && gps<=ref+30000)fresh.add(id);
        }
      }
      const coverage=await env.DB.prepare(`SELECT count(DISTINCT j.key) AS n FROM scans s,
        json_each(s.payload,'$.rows') j WHERE s.minute BETWEEN ? AND ?`).bind(x.minute-9,x.minute).first();
      return Response.json({son10DakikaHat:coverage.n,taramaAnindaGuncelGPS:fresh.size,eskiVeyaGecersizGPS:all.size-fresh.size,tekrar:x.retries||0,kaynak:x.source,hedef:x.target||fixed.length+rotating,turDakika:Math.ceil(rest.length/rotating),sureSn:x.elapsed?Math.round(x.elapsed/1000):null,durum:x.progress?(Date.now()-x.minute*60000>90000?'Eksik tur':'İkinci grup bekleniyor'):Object.values(x.errors).includes('429')?'Servis sınırı':'Tur tamamlandı',zaman:new Date(x.minute*60000).toISOString(),yanit:Object.keys(x.rows).length,hata:Object.keys(x.errors).length,arac:Object.values(x.rows).reduce((n,a)=>n+a.length,0)});
    }
    const after=Number(u.searchParams.get('after')||Math.floor(Date.now()/60000)-11);
    if(!Number.isSafeInteger(after))return new Response('Invalid minute',{status:400});
    const result=await env.DB.prepare('SELECT payload FROM scans WHERE minute>? AND (COALESCE(json_extract(payload, \'$.progress\'),0)=0 OR minute*60000+90000<=?) ORDER BY minute LIMIT 15').bind(after,Date.now()).all();
    return new Response('['+result.results.map(x=>x.payload).join(',')+']',{headers});
  }
};
