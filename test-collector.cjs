const fs=require('node:fs'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
for(const all of [false,true]){
 const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/iett-');
 const path=dir+'/record.json', initial='{"rows":[],"cursor":0}';
 fs.writeFileSync(path,initial);
 const result=spawnSync(process.execPath,['-e',`
 global.fetch=async (url,opts)=>{
   if(${all} || opts.body || url.includes('/142A/'))throw Error('timeout');
   return {ok:true,json:async()=>[]}
 };
 require('./collect.cjs')`],{env:{...process.env,NODE_ENV:'test',RUNNER_TEMP:dir}});
 const raw=fs.readFileSync(path,'utf8');
 assert.equal(result.status,all?1:0,result.stderr.toString());
 if(all)assert.equal(raw,initial);
 else {const data=JSON.parse(raw);assert.equal(data.checked.length,810);assert.equal(new Set([...data.checked,...data.failed]).size,811);assert.equal(data.total,811);assert.deepEqual(data.failed,['142A'])}
 fs.rmSync(dir,{recursive:true});
}
