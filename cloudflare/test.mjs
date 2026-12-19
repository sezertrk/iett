import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import app,{scan,plan,stampWithZone,partition} from './worker.mjs';
const conn=new DatabaseSync(':memory:');
const DB={prepare(q){return {args:[],bind(...a){this.args=a;return this},run(){return conn.prepare(q).run(...this.args)},first(){return conn.prepare(q).get(...this.args)},all(){return {results:conn.prepare(q).all(...this.args)}}}},batch(stmts){return stmts.map(s=>s.all())}};
const get=async path=>(await app.fetch(new Request('https://example.org/'+path),{DB})).json();
for(let m=0;m<807;m++){
  const group=plan(m);

  assert.equal(new Set(group).size,141);
  assert.deepEqual([group[0],group[47],group[94],group[1]],['142A','142','142B','146']);
  assert.equal(new Set(Array.from({length:6},(_,i)=>plan(m+i)).flat()).size,811);
}
const m=Math.floor(Date.now()/60000);
let count=0;
globalThis.fetch=async()=>{count++;if(count===2)throw Error('timeout');return new Response('<GetHatOtoKonum_jsonResult>[]</GetHatOtoKonum_jsonResult>')};
await scan(DB,m,1);
assert.equal((await get('scans?after='+(m-1))).length,0);
await scan(DB,m,0);
await scan(DB,m,0);
assert.equal((await get('status')).yanit,94);
await scan(DB,m,2);
const data=await get('status');
assert.equal(data.yanit,141);
assert.equal(data.tekrar,1);
assert.equal(data.turDakika,6);
assert.equal((await get('scans?after='+(m-1))).length,1);
globalThis.fetch=async()=>new Response('',{status:429});
await scan(DB,m+1,0);await scan(DB,m+1,1);await scan(DB,m+1,2);
assert.equal((await get('status')).durum,'Servis sınırı');
assert.equal((await get('status')).son10DakikaHat,141);

assert.equal(Date.parse(stampWithZone('2026-12-16 05:59:54')),Date.parse('2026-12-16T02:59:54Z'));

for(const cron of ['*/2 * * * *','1-59/2 * * * *'])assert.equal(partition(cron),1);
for(const cron of ['0-29 * * * *','30-59 * * * *'])assert.equal(partition(cron),2);
globalThis.fetch=async()=>Response.json([]);
for(let i=2;i<8;i++)for(const g of [2,0,1])await scan(DB,m+i,g);
assert.equal((await get('status')).son6DakikaHat,811);

// Exercise the real signature check against a disposable test key.
const {generateKeyPairSync,sign}=await import('node:crypto');
const {readFileSync}=await import('node:fs');
const pair=generateKeyPairSync('rsa',{modulusLength:2048});
const pub=pair.publicKey.export({type:'spki',format:'der'}).toString('base64');
const source=readFileSync(new URL('./worker.mjs',import.meta.url),'utf8')
 .replace(/^import lines .*$/m,'const lines='+JSON.stringify(['142A'])+';')
 .replace(/decode\('MIIB[^']+'\)/,"decode('"+pub+"')");
const {default:testApp}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const store=new DatabaseSync(':memory:');
const testDB={prepare(sql){return {sql,args:[],all(){return testDB.batch([this])[0]},bind(...args){this.args=args;return this}}},batch(statements){return statements.map(({sql,args})=>{
 const stmt=store.prepare(sql); return stmt.columns().length?{results:stmt.all(...args),meta:{}}:{results:[],meta:stmt.run(...args)};
})}};
const send=async value=>{
 const body=JSON.stringify(value);
 const headers={'X-Collector-Signature':sign('sha256',Buffer.from(body),pair.privateKey).toString('base64')};
 return testApp.fetch(new Request('https://test/backup',{method:'POST',headers,body}),{DB:testDB});
};
const minute=Math.floor(Date.now()/60000);
const packet={minute,source:'alternate',rows:{'142A':[['X',null,new Date().toISOString(),41,29,null,1,'G']]},report:{state:'saved',fixes:1}};
assert.equal((await (await send(packet)).json()).saved,true);
assert.equal((await (await send(packet)).json()).saved,false);
assert.equal((await send({...packet,minute:minute-5})).status,400);
const stat=await (await testApp.fetch(new Request('https://test/status'),{DB:testDB})).json();
assert.equal(stat.stats.drive.fixes,1);
assert.equal(stat.taramaAnindaGuncelGPS,1);
assert.equal((await send({...packet,rows:{},report:{state:'unreachable',fixes:0}})).status,200);
assert.equal(store.prepare('select count(*) n from scans').get().n,1);
