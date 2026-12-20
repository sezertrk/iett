Deno.serve(async req=>{
 const secret=req.headers.get('x-fleet');
 if(!secret||!/^[a-f0-9]{64}$/.test(secret))return new Response(null,{status:403});
 const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 async function write(op:string,snapshot:any=null,issue:any=null){
 const r=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/iett_feed_write',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({secret,op,snapshot,issue})});
 if(!r.ok)throw Error('db');
 return await r.json();
 }
 if(!await write('start'))return new Response(null,{status:403});
 try{
 const r=await fetch("https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx",{method:"POST",headers:{"Content-Type":"text/xml; charset=utf-8",SOAPAction:'"http://tempuri.org/GetFiloAracKonum_json"'},body:'<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetFiloAracKonum_json xmlns="http://tempuri.org/"/></soap:Body></soap:Envelope>',signal:AbortSignal.timeout(24000),redirect:'manual'});
 if(!r.ok)throw Error('HTTP '+r.status);
 const raw=(await r.text()).split('<GetFiloAracKonum_jsonResult>')[1].split('</GetFiloAracKonum_jsonResult>')[0];
 const points=JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&amp;','&')).filter((v:any)=>v.KapiNo&&v.Saat).map((v:any)=>[v.KapiNo,v.Saat,v.Enlem,v.Boylam]);
 if(!points.length)throw Error('empty');
 await write('done',{at:Date.now(),points});
 }catch(e){await write('done',null,/^HTTP \d+$/.test(e.message)?e.message:e.name==='TimeoutError'?'İBB zaman aşımı':'İBB yanıtı alınamadı')}
 return new Response("ok");
})
