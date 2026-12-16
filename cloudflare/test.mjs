import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import app,{scan,plan} from './worker.mjs';
const conn=new DatabaseSync(':memory:');
const DB={prepare(q){return {args:[],bind(...a){this.args=a;return this},run(){return conn.prepare(q).run(...this.args)},first(){return conn.prepare(q).get(...this.args)},all(){return {results:conn.prepare(q).all(...this.args)}}}},batch(stmts){for(const s of stmts)s.run()}};
globalThis.fetch=async()=>new Response('<GetHatOtoKonum_jsonResult>[{"kapino":"A","guzergahkodu":"142A_G_D0","enlem":41,"boylam":29}]</GetHatOtoKonum_jsonResult>');
assert.equal(new Set(Array.from({length:20},(_,i)=>plan(i)).flat()).size,811);
const get=async path=>(await app.fetch(new Request('https://example.org/'+path),{DB})).json();
await scan(DB,100);await scan(DB,100);assert.equal((await get('')).yanit,45);
assert.equal((await get('scans?after=99')).length,1);
await scan(DB,1540);assert.equal((await get('scans?after=99')).length,1);

for(let m=0;m<807;m++){
  const group=plan(m);
  assert.equal(new Set(group).size,45);
  assert.deepEqual(group.slice(0,4),['142A','142','142B','146']);
  assert.equal(new Set(Array.from({length:20},(_,i)=>plan(m+i)).flat()).size,811);
}
let count=0;
globalThis.fetch=async url=>{count++;if(url.includes('ibb.gov'))throw Error('timeout');return Response.json([])};
await scan(DB,1541);
assert.equal(count,46);
assert.equal((await get('status')).yanit,45);
assert.equal((await get('status')).turDakika,20);
globalThis.fetch=async()=>new Response('',{status:429});
await scan(DB,1542);
assert.equal((await get('status')).durum,'Servis sınırı');
