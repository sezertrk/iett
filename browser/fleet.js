let pending;
async function scan(){
 const now=Date.now(),tr=new Date(now+10800000);
 if(tr.getUTCHours()*60+tr.getUTCMinutes()<([0,6].includes(tr.getUTCDay())?335:330))return {error:'Gece arası'};
 const {next}=await chrome.storage.local.get('next');
 if(next>now)return (await chrome.storage.session.get('frame')).frame||{error:'Sonraki sorgu bekleniyor'};
 await chrome.storage.local.set({next:now+60000});
 let frame;
 try{
  const res=await fetch('https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx',{
   method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{'Content-Type':'text/xml; charset=utf-8','SOAPAction':'"http://tempuri.org/GetFiloAracKonum_json"'},
   body:'<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetFiloAracKonum_json xmlns="http://tempuri.org/"/></soap:Body></soap:Envelope>'
  });
  if(!res.ok)throw Error('HTTP '+res.status);
  const raw=(await res.text()).split('<GetFiloAracKonum_jsonResult>')[1].split('</GetFiloAracKonum_jsonResult>')[0];
  const points=JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&amp;','&')).filter(v=>v.KapiNo&&v.Saat).map(v=>[v.KapiNo,v.Saat,v.Enlem,v.Boylam]);
  if(!points.length)throw Error();
  frame={at:Date.now(),points};
 }catch(e){
  const limited=e.message==='HTTP 429';
  await chrome.storage.local.set({next:Date.now()+(limited?3600000:300000)});
  frame={error:limited?'İBB sorgu sınırı · 1 saat ara':'İBB yanıtı alınamadı · 5 dakika ara'};
 }
 await chrome.storage.session.set({frame});
 return frame;
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg!=='fleet'||!sender.url?.startsWith('https://sezertrk.github.io/iett/')||sender.frameId!==0)return;
 pending??=scan().finally(()=>pending=null);
 pending.then(reply,()=>reply({error:'Tarayıcı depolama hatası'}));
 return true;
});
