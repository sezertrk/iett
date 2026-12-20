import {collect} from './worker.mjs';
import assert from 'node:assert/strict';
let calls=0,result;
global.fetch=async(url,o)=>{
 calls++;
 assert.match(o.body,/GetFiloAracKonum_json/);
 return new Response('<GetFiloAracKonum_jsonResult>[{"KapiNo":"A-001","Saat":"12:34:56","Enlem":41,"Boylam":29}]</GetFiloAracKonum_jsonResult>');
};
let changes=1;
const db={prepare(sql){return {bind(...args){result=args;return this},run(){return {meta:{changes}}}}}};
await collect(db);
assert.deepEqual(JSON.parse(result[1]),[['A-001','12:34:56',41,29]]);
changes=0;
await collect(db);
assert.equal(calls,1);
