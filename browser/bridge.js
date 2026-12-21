let busy=false;
window.addEventListener('iett-request',async()=>{
 if(busy)return;
 busy=true;
 try{
  const frame=await chrome.runtime.sendMessage('fleet');
  window.dispatchEvent(new CustomEvent('iett-response',{detail:frame}));
 }catch{window.dispatchEvent(new CustomEvent('iett-response',{detail:{error:'Eklenti bağlantısı kesildi. Sayfayı yenileyin.'}}))}
 finally{busy=false}
});
document.documentElement?.setAttribute('data-iett-browser','1');
document.addEventListener('DOMContentLoaded',()=>document.documentElement.setAttribute('data-iett-browser','1'));
