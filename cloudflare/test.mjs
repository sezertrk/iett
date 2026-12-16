import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import app,{scan,plan,stampWithZone} from './worker.mjs';
const conn=new DatabaseSync(':memory:');
const DB={prepare(q){return {args:[],bind(...a){this.args=a;return this},run(){return conn.prepare(q).run(...this.args)},first(){return conn.prepare(q).get(...this.args)},all(){return {results:conn.prepare(q).all(...this.args)}}}},batch(stmts){for(const s of stmts)s.run()}};
const get=async path=>(await app.fetch(new Request('https://example.org/'+path),{DB})).json();
for(let m=0;m<807;m++){
  const group=plan(m);
  assert.equal(new Set(Array.from({length:20},(_,i)=>plan(m+i).slice(0,45)).flat()).size,811);
  assert.equal(new Set(group).size,90);
  assert.deepEqual(group.slice(0,4),['142A','142','142B','146']);
  assert.equal(new Set(Array.from({length:10},(_,i)=>plan(m+i)).flat()).size,811);
}
const m=Math.floor(Date.now()/60000);
let count=0;
globalThis.fetch=async()=>{count++;if(count<=2)throw Error('timeout');return Response.json([])};
await scan(DB,m,1);
assert.equal((await get('scans?after='+(m-1))).length,0);
await scan(DB,m,0);
await scan(DB,m,0);
const data=await get('status');
assert.equal(data.yanit,90);
assert.equal(data.tekrar,2);
assert.equal(data.turDakika,10);
assert.equal((await get('scans?after='+(m-1))).length,1);
globalThis.fetch=async()=>new Response('',{status:429});
await scan(DB,m+1,0);await scan(DB,m+1,1);
assert.equal((await get('status')).durum,'Servis sınırı');
assert.equal((await get('status')).son10DakikaHat,90);

assert.equal(Date.parse(stampWithZone('2026-12-16 05:59:54')),Date.parse('2026-12-16T02:59:54Z'));
