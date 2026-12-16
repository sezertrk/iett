const fs=require('node:fs'), PAGE=fs.readFileSync('index.html','utf8');
const data=id=>JSON.parse(PAGE.split('id="'+id+'">',2)[1].split('</script>',1)[0]);
const stops=data('stop-data'),branchLabels=data('branch-labels'),index=data('index-data');
const catalog=new Map(index.map(([code],i)=>[code,i]));
const parts=PAGE.split(/<script type="application\/json" id="line-\d+">/).slice(1);
const cache=new Map();
function lineFor(code) {
  if(!cache.has(code)){
    if(cache.size>=40)cache.delete(cache.keys().next().value);
    const variants=JSON.parse(parts[catalog.get(code)].split('</script>',1)[0]);
    cache.set(code,{code,variants,paths:new Map(),distances:new Map()});
  }
  return cache.get(code);
}
const priority=['142A','142','142B','146'];
// The alternate feed inserts hyphens into e.g. IBB door numbers M2503 and K1600.
const vehicleId=value=>String(value).replace(/[\s-]/g,'').toUpperCase();
async function queryLine(code){
  const base='https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx';
  const method='GetHatOtoKonum_json';
  const body='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetHatOtoKonum_json xmlns="http://tempuri.org/"><HatKodu>'+code+'</HatKodu></GetHatOtoKonum_json></soap:Body></soap:Envelope>';
  const res=await fetch(base,{method:'POST',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'text/xml; charset=utf-8','SOAPAction':'"http://tempuri.org/'+method+'"'},body});
  if(res.status===429)throw Error('rate');
  if(!res.ok)throw Error('İBB '+res.status);
  const xml=await res.text(),text=xml.match(/<GetHatOtoKonum_jsonResult>([\s\S]*?)<\/GetHatOtoKonum_jsonResult>/)?.[1];
  if(!text)throw Error('İBB yanıtı boş');
  const rows=JSON.parse(text.replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>'));
  return normalizeRows(code,rows);
}
function normalizeRows(code,rows){
  const buses=new Map(),now=Date.now();
  for(const row of rows){
    const branch=String(row.guzergahkodu||'').trim(),bus=String(row.kapino||'').trim();
    const gps=Date.parse(String(row.son_konum_zamani).replace(' ','T')+'+03:00');
    const lat=Number(row.enlem),lon=Number(row.boylam);
    if(!bus || bus.length>30 || branch.length>64 || !branch.startsWith(code+'_') || !(gps>=now-300000 && gps<=now+30000) ||
        !(lat>=40.5 && lat<=41.7 && lon>=27.5 && lon<=30.5) || buses.get(bus)?.gps>=gps)continue;
    buses.set(bus,{kapino:bus,latitude:lat,longitude:lon,route_code:code,route_variant:branch,
      nearest_stop:row.yakinDurakKodu,direction_letter:branch.split('_').at(-2),last_seen:new Date(gps).toISOString(),gps,source:'ibb'});
  }
  return [...buses.values()];
}
async function backup(code){
  const r=await fetch('https://iettapi.pcislocked.net/v1/routes/'+encodeURIComponent(code)+'/buses',{signal:AbortSignal.timeout(9000),headers:{Accept:'application/json'}});
  if(r.status===429)throw Error('rate');
  if(!r.ok)throw Error('Yedek '+r.status);
  return matchBackup(code,await r.json());
}
function matchBackup(code,rows){
  const line=lineFor(code),now=Date.now(),out=[];
  for(const b of rows){
    const lat=Number(b.latitude),lon=Number(b.longitude),seq=Number(b.stop_sequence)-1;
    let gps=Date.parse(b.last_seen);
    if(gps>now+60000 && /[+]0000$/.test(b.last_seen))gps-=10800000;
    const dir=b.direction_letter;
    if(b.route_code!==code || !b.kapino || !['G','D'].includes(dir) || !(gps>=now-300000 && gps<=now+30000) || !(lat>=40.5 && lat<=41.7 && lon>=27.5 && lon<=30.5))continue;
    const options=line.variants.filter(v=>v[7].split('_').at(-2)===dir);
    const matches=[];
    for(const v of options){
      if(seq>=0 && seq>=v[6].length)continue;
      const stop=stops[v[6][seq]];
      const dist=stop?Math.hypot((stop[1]-lat)*111000,(stop[2]-lon)*84000):0;
      if(dist>1100)continue;
      const path=measureRoute(line,v);
      if(locate(path,lat,lon,null,95)!=null)matches.push([v,dist]);
    }
    matches.sort((a,b)=>a[1]-b[1]);
    const distinct=matches.length===1 || (matches.length>1 && matches[0][1]<480 && matches[1][1]-matches[0][1]>220);
    const branch=distinct?matches[0][0][7]:code+'_'+dir+'_BELIRSIZ';
    out.push({kapino:String(b.kapino),latitude:lat,longitude:lon,gps,route_code:code,route_variant:branch,stop_sequence:seq+1,
      last_seen:new Date(gps).toISOString(),source:options.length===1 && distinct?'single':'matched',direction_letter:dir});
  }
  return out;
}
  function decodePath(encoded) {
    const points = [];
    let lat = 0;
    let lon = 0;
    let index = 0;
    function readDelta() {
      let number = 0;
      let shift = 0;
      let chunk;
      do {
        chunk = encoded.charCodeAt(index++) - 63;
        number |= (chunk & 31) << shift;
        shift += 5;
      } while (chunk >= 32);
      return (number >>> 1) ^ -(number & 1);
    }
    while (index < encoded.length) {
      lat += readDelta();
      lon += readDelta();
      points.push([lat / 1e5, lon / 1e5]);
    }
    return points;
  }
  function measureRoute(line, variant) {
    if (line.distances.has(variant)) return line.distances.get(variant);
    const points = routePath(line, variant);
    const segments = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      const [lat, lon] = points[i - 1];
      const dy = (points[i][0] - lat) * 111_000;
      const dx = (points[i][1] - lon) * 84_000;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      segments.push({ lat, lon, dy, dx, length, before: total });
      total += length;
    }
    const result = { segments, total };
    line.distances.set(variant, result);
    return result;
  }
  function routePath(line, variant) {
    if (!line.paths.has(variant)) line.paths.set(variant, decodePath(variant[5]));
    return line.paths.get(variant);
  }
// Shared between the downloadable map and the archive. Positive timestamps are
// GPS observations, negative timestamps are interpolations, never schedule data.
function locate(path,lat,lon,hint,radius=120) {
  let score=Infinity, result=null;
  for(const seg of path.segments){
    const x=(lon-seg.lon)*84000,y=(lat-seg.lat)*111000;
    const f=Math.max(0,Math.min(1,(x*seg.dx+y*seg.dy)/(seg.length**2)));
    const d=(x-f*seg.dx)**2+(y-f*seg.dy)**2;
    if(d>radius**2)continue;
    const at=seg.before+f*seg.length;
    const cost=d+(hint==null?0:Math.min(4900,((at-hint)/28)**2));
    if(cost<score){score=cost; result=at}
  }
  return result===null ? null : Math.round(result);
}
function stopMeters(path,v) {
  if(path.markers)return path.markers;
  const refs=v[6],out=[];
  for(let i=0;i<refs.length;i++){
    const [,lat,lon]=stops[refs[i]];
    const pos=locate(path,lat,lon,path.total*i/Math.max(1,refs.length-1),90);
    out.push(pos);
  }
  return path.markers=out;
}
function advance(line,v,row,gps,previous) {
  const {latitude:lat,longitude:lon}=row,bus=String(row.kapino),code=line.base||line.code,branch=v[7];
  const route=branchLabels[branch]||code, refs=v[6],path=measureRoute(line,v),marks=stopMeters(path,v);
  let t=previous && previous.branch===branch && gps-previous.last<=900000 ? previous:null;
  if(t && gps<=t.last)return t;
  let hint=t?.pos??null;
  if(row.stop_sequence>0 && marks[row.stop_sequence-1]!=null)hint=marks[row.stop_sequence-1];
  else if(row.nearest_stop){
    const choices=[];
    refs.forEach((id,i)=>{if(stops[id][3] && stops[id][3]===String(row.nearest_stop) && marks[i]!=null)choices.push(marks[i])});
    if(choices.length)hint=choices.sort((a,b)=>Math.abs(a-(hint||0))-Math.abs(b-(hint||0)))[0];
  }
  if(t?.end && gps-t.end>90000 && refs[0]===refs.at(-1)) hint=0;
  const pos=locate(path,lat,lon,hint);
  if(t && pos!==null && t.pos!==null && pos<Math.min(path.total*.16,1200) &&
     t.pos-pos>Math.min(path.total*.42,1800) && (pos<350 || t.end || row.stop_sequence<=2)) t=null;
  if(!t)t={code,route,bus,branch,start:gps,key:[code,bus,branch,gps].join('/'),events:{},pos:null,last:0,fixes:0,source:row.source||'estimated'};
  if(row.source==='ibb')t.source='ibb';
  const gap=gps-t.last, delta=pos-t.pos;
  if(t.last && gap>=90000)t.breaks=[...(t.breaks||[]),[t.last,gps]].slice(-32);
  if(t.last && gap>(t.gap||0)){t.gap=gap;t.gapAt=t.last}
  const steady=pos!==null && t.pos!==null && gap>0 && gap<=100000 && delta>0 && delta<=Math.min(1600,60+gap*.029);
  if(pos!==null && refs.length){
    let near=-1, minimum=45;
    refs.forEach((id,i)=>{
      if(marks[i]==null || Math.abs(pos-marks[i])>65)return;
      const [,y,x]=stops[id], d=Math.hypot((lat-y)*111000,(lon-x)*84000);
      if(d<minimum){near=i;minimum=d}
    });
    if(near===0 && !Object.keys(t.events).length){t.atStart=gps;delete t.departure}
    if(t.atStart && near!==0 && pos>(marks[0]||0)+35){
      if(gps-t.atStart<=100000 && steady){
        t.departure=t.events[0]=-Math.round((t.atStart+gps)/2);
      }
      delete t.atStart;
    }
    if(t.atStart && gps-t.atStart>100000)delete t.atStart;
    if(near>0 && near<refs.length-1){
      if(t.near!==near || gap>90000)t.since=gps;
      if(gps-t.since>(t.dwell||0)){t.dwell=gps-t.since;t.dwellAt=near}
    }
    t.near=near;
    for(let i=1;i<refs.length;i++){
      const m=marks[i];
      if(t.events[i] || i<(t.high||0))continue;
      if(near===i)t.events[i]=gps;
      else if(steady && m!=null && t.pos<m && m<=pos)t.events[i]=-Math.round(t.last+gap*(m-t.pos)/delta);
      if(t.events[i])t.high=i;
    }
    if(t.events[refs.length-1])t.end=Math.abs(t.events[refs.length-1]);
    if(!t.departure && !t.atStart && v[9]>=180 && path.total && v[9]*pos/path.total>120){
      t.departure=-Math.round((gps-v[9]*1000*pos/path.total)/300000)*300000;
    }
    t.outSince=0;
  }else if(pos===null){
    if(!t.outSince || gap>90000)t.outSince=gps;
    t.offroute=Math.max(t.offroute||0,gps-t.outSince);t.near=-1;
  }
  t.fixes++;t.pos=pos;t.last=gps;
  return t;
}
function metrics(t,v) {
  const ev=t.events, n=v?.[6].length||0;
  const stats={duration:null,longest:null,shortest:null,gap:t.gap>=90000?t.gap:null,
    dwell:t.dwell>=60000?t.dwell:null,missing:null,delay:null,offroute:t.offroute>=60000?t.offroute:null};
  const ids=Object.keys(ev).map(Number);
  if(ids.length>1)stats.missing=(ids.at(-1)-ids[0]+1-ids.length)||null;
  if(!v || t.legacy || !['ibb','single'].includes(t.source))return stats;
  if(ev[0] && ev[n-1] && ids.length>=Math.ceil(n*.8) && !(t.gap>150000)){
    const d=Math.abs(ev[n-1])-Math.abs(ev[0]);
    if(d>=60000 && d<=8*3600000){
      stats.duration=d;
      if(v[9]>0 && d>v[9]*1000)stats.delay=d-v[9]*1000;
    }
  }
  for(let i=1;i<n;i++){
    if(!ev[i] || !ev[i-1])continue;
    const d=Math.abs(ev[i])-Math.abs(ev[i-1]);
    if(d<5000 || d>3600000 || (ev[i]<0 && ev[i-1]<0))continue;
    if((t.breaks||[[t.gapAt,t.gapAt+t.gap]]).some(([a,b])=>b-a>=90000 && a>=Math.abs(ev[i-1]) && a<Math.abs(ev[i])))continue;
    const a=stops[v[6][i-1]],b=stops[v[6][i]];
    const meters=Math.hypot((a[1]-b[1])*111000,(a[2]-b[2])*84000);
    if(meters<35 || meters>d*.031+60)continue;
    if(!stats.longest || d>stats.longest){stats.longest=d;stats.longAt=i}
    if(!stats.shortest || d<stats.shortest){stats.shortest=d;stats.shortAt=i}
  }
  return stats;
}

function startCheck(events,v){
  const actual=Math.abs(events[0]);
  if(!actual || !v)return null;
  const midnight=Math.floor((actual+10800000)/86400000)*86400000-10800000;
  let nearest=null;
  for(const shift of [-1,0,1]){
    const day=midnight+shift*86400000,w=new Date(day+10800000).getUTCDay();
    const times=v[8]?.[w===0?2:w===6?1:0]||'';
    for(let i=0;i+3<times.length;i+=4){
      const planned=day+(Number(times.slice(i,i+2))*60+Number(times.slice(i+2,i+4)))*60000;
      const diff=actual-planned;
      if(!nearest||Math.abs(diff)<Math.abs(nearest.diff))nearest={actual,planned,diff};
    }
  }
  return nearest;
}
function unusualLegs(t){
  const list=[];
  for(const key of Object.keys(t.events)){
    const i=Number(key),a=Math.abs(t.events[i-1]),b=Math.abs(t.events[i]);
    if(!a||b-a<300000)continue;
    const gap=(t.breaks||[]).some(([x,y])=>x<b&&y>a)||(t.gap>=90000&&t.gapAt<b&&t.gapAt+t.gap>a);
    list.push({i,d:b-a,gap});
  }
  return list.sort((a,b)=>b.d-a.d);
}

async function collect(){
 const file=(process.env.RUNNER_TEMP||'..')+'/record.json';
 const old=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{rows:[],cursor:0};
 const rest=[...catalog.keys()].filter(c=>!priority.includes(c));
 const started=Date.now();
 const batch=priority.concat(rest.slice(old.cursor),rest.slice(0,old.cursor));
 let paused=false;
 const limited=new Set();
 const recent=new Map(), records=new Map(), checked=[],failed=[];
 for(const t of old.rows)if(t.last>Date.now()-7*86400000){
   records.set(t.key,t);
   if(!recent.has(t.bus))recent.set(t.bus,t);
 }
 let fixes=0,unknown=0;
 async function scan(code){
   let rows;
   try{rows=await queryLine(code)}catch(e){if(e.message==='rate')paused=true}
   if(!rows && !paused && !limited.size)try{rows=await backup(code)}catch(e){if(e.message==='rate')limited.add('backup')}
   if(!rows){failed.push(code);return}
   checked.push(code);
   const line=lineFor(code);
   for(const r of rows){
     const v=line.variants.find(v=>v[7]===r.route_variant);
     if(!v){unknown++;continue}
     r.kapino=vehicleId(r.kapino);
     const prev=recent.get(r.kapino);
     if(prev && prev.last>=r.gps)continue;
     const t=advance(line,v,r,r.gps,prev);
     t.stats=metrics(t,v);
     recent.set(t.bus,t); records.set(t.key,t); fixes++;
   }
 }

 let next=0;
 async function worker(){
   while(next<batch.length&&!paused&&Date.now()-started<480000){
     const code=batch[next++], at=Date.now();
     await scan(code);
     if((checked.length+failed.length)%100===0)console.log('Taranan',checked.length,failed.length);
     if(process.env.NODE_ENV!=='test')await new Promise(r=>setTimeout(r,Math.max(0,1000-Date.now()+at)));
   }
 }
 await Promise.all(Array.from({length:5},worker));
 if(!checked.length){
   console.error("Hiçbir hat yanıt vermedi. Arşiv korunuyor.",failed.length);
   process.exitCode=1;
   return;
 }
 const rows=[...records.values()].sort((a,b)=>b.last-a.last).slice(0,7000);
 const meta={time:Date.now(),started,total:batch.length,cursor:(old.cursor+Math.max(0,next-priority.length))%rest.length,checked,failed,fixes,unknown};
 console.log({checked:checked.length,failed:failed.length,fixes,unknown,rows:rows.length});
 fs.writeFileSync(file,JSON.stringify({...meta,rows}));
}
collect();
