export default {
 async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(['/backup','/scans','/fleet','/status'].includes(path))return new Response(null,{status:410});
 return env.ASSETS.fetch(request);
 }
};
