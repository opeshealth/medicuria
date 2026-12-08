// Audit SY-01: without crypto.randomUUID (plain http on the local network) the id must still be a fresh random v4, never a shared constant.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {join} from "node:path";
import {intentIds,uuidV4} from "./uuid.ts";

const V4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const noRandomUUID={getRandomValues:a=>globalThis.crypto.getRandomValues(a)};

test("uses crypto.randomUUID when the page has it",()=>{
 assert.equal(uuidV4({randomUUID:()=>"from-native"}),"from-native");
});
test("without randomUUID it builds a random version-4 id from getRandomValues",()=>{
 const seen=new Set();
 for(let i=0;i<2000;i++){const id=uuidV4(noRandomUUID);assert.match(id,V4);seen.add(id);}
 assert.equal(seen.size,2000,"every id differs");
});
test("sets the version and variant bits whatever the random bytes are",()=>{
 assert.equal(uuidV4({getRandomValues:a=>a.fill(0xff)}),"ffffffff-ffff-4fff-bfff-ffffffffffff");
 assert.equal(uuidV4({getRandomValues:a=>a.fill(0)}),"00000000-0000-4000-8000-000000000000");
});
test("with no random source at all it fails instead of returning a fixed id",()=>{
 assert.throws(()=>uuidV4({}),/no_secure_random_source/);
});
test("one id per intent: reused on retry, new after a definite answer or for changed inputs",()=>{
 let n=0;const ids=intentIds(()=>"id-"+(++n));
 const a=ids.id("order A");
 assert.equal(ids.id("order A"),a,"retry before an answer");
 ids.settle("order A",503);assert.equal(ids.id("order A"),a,"5xx is not an answer");
 ids.settle("order A",0);assert.equal(ids.id("order A"),a,"network failure is not an answer");
 assert.notEqual(ids.id("order B"),a,"changed inputs are a new intent");
 ids.settle("order A",201);assert.notEqual(ids.id("order A"),a,"after success the next intent is new");
 const c=ids.id("order C");ids.settle("order C",409);assert.notEqual(ids.id("order C"),c,"a refusal settles the intent");
});
test("no fixed fallback UUID constant remains in the web client sources",()=>{
 const roots=["components","lib","app"].map(d=>new URL("../"+d+"/",import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,"$1"));
 const bad=[];
 const walk=dir=>{for(const f of readdirSync(dir)){const p=join(dir,f);if(f==="node_modules"||f===".next")continue;const st=statSync(p);
  if(st.isDirectory())walk(p);else if(/\.(tsx?|mjs)$/.test(f)&&!/synthetic-preview|\.test\./.test(p)){const src=readFileSync(p,"utf8");
   if(/randomUUID\s*\?\s*crypto\.randomUUID\(\)\s*:\s*"[0-9a-f-]{36}"/.test(src))bad.push(p);}}};
 roots.forEach(walk);
 assert.deepEqual(bad,[]);
});
