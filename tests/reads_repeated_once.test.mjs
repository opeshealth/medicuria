// One slow service gets at most TWO requests for one read, however many layers repeat: page, client and the browser's own fetch (lib/steady-reads.mjs).
// Run: node --test tests/reads_repeated_once.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const web=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../apps/web"),ts=createRequire(path.join(web,"package.json"))("typescript");
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true}); // Node has a navigator that does not say whether it is online
/** Loads the real clients in one module memory, as the browser does, so that all of them share lib/read-again.mjs. */
const cache=new Map();
function load(file){
 file=path.resolve(web,file);
 if(!existsSync(file)||!path.extname(file))file=[".ts",".tsx",".mjs"].map(x=>file+x).find(existsSync)??file;
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const own=createRequire(file);
 new Function("require","module","exports",out)(n=>n.startsWith(".")?load(path.resolve(path.dirname(file),n)):own(n),module,module.exports);
 return module.exports;
}
const {asRefresh,readTwice}=load("lib/read-again.mjs"),{createSteadyReads}=load("lib/steady-reads.mjs");
const reply=(status,body={error:"unavailable"})=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
/** Puts the browser's fetch layer in front, as lib/steady-reads-browser.ts does, and counts what reaches the service. */
async function count(answer,run,options={}){
 const real=globalThis.fetch,seen=new Map();let place="/a";
 const reads=createSteadyReads({fetch:async(input,init)=>{const k=(init?.method??"GET")+" "+input;seen.set(k,(seen.get(k)??0)+1);return answer(seen.get(k),init);},
  origin:"https://hospital.test",sleep:async()=>{if(options.leave)place="/b";},later:()=>0,online:()=>true,place:()=>place,...options.reads});
 globalThis.fetch=reads.fetch;
 try{const value=await run().catch(e=>e);return {most:Math.max(0,...seen.values()),value,reads};}finally{globalThis.fetch=real;}
}
const clients={
 "clinical-bff":m=>()=>m("lib/clinical-bff.ts").bff("lab","GET","orders/1"),
 pharmacy:m=>()=>m("lib/clinical-bff.ts").bff("pharmacy","GET","batches"),
 operations:m=>()=>m("lib/facility-configuration/api.ts").call("M29/x"),
 hr:m=>()=>m("lib/hr/client.ts").call("GET","me/leave"),
 imaging:m=>()=>m("lib/imaging/client.ts").imaging("GET","requests/1"),
 insurance:m=>()=>m("lib/insurance/client.ts").api("GET","payers"),
 billing:m=>()=>m("lib/billing-and-cashier/client.ts").call("GET","bills"),
 nursing:m=>()=>m("lib/nursing/client.ts").nursingCall("GET","policies"),
 "dose administration":m=>()=>m("lib/dose-administration/client.ts").medicationCall("GET","due"),
 medication:m=>()=>m("lib/medication/client.ts").medicationCall("GET","orders"),
 allergies:m=>()=>m("lib/allergies/client.ts").allergyCall("GET","list"),
 nutrition:m=>()=>m("lib/nutrition/client.ts").call("GET","diets"),
 "blood bank":m=>()=>m("lib/blood-bank/client.ts").api("GET","units"),
 content:m=>()=>m("lib/content/client.ts").call("GET","formulary"),
};
const cut=()=>{throw new TypeError("Failed to fetch");},late=()=>{throw new DOMException("time","TimeoutError");};
for(const [name,make] of Object.entries(clients))test(name+": two requests at most, one for an answer, one for a timed refresh",async()=>{
 const ask=make(load);
 for(const [what,answer] of [["502",()=>reply(502)],["503",()=>reply(503)],["504",()=>reply(504)],["lost",cut]]){
  assert.equal((await count(answer,ask)).most,2,what);
  // A page that repeats on top of the client, twice over, adds nothing.
  assert.equal((await count(answer,()=>readTwice(()=>readTwice(async()=>{const r=await ask().catch(e=>e);return {status:r?.status??0};})))).most,2,what+" under two more layers");
  assert.equal((await count(answer,()=>asRefresh(ask))).most,1,what+" on a timed refresh");
 }
 for(const status of [400,401,403,404,409,429])assert.equal((await count(()=>reply(status),ask)).most,1,String(status));
 assert.ok((await count(late,ask)).most<=2,"time limit");
});
test("a time limit is asked once more, and that second question is not repeated again when it fails",async()=>{
 const signal=()=>AbortSignal.abort(new DOMException("time","TimeoutError"));
 const ask=()=>readTwice(()=>fetch("/api/x",{signal:signal()}).then(r=>r,()=>({status:0})),{wait:0});
 assert.equal((await count(late,ask)).most,2);
 // Also when the second question goes out later than the call that repeats it, so only the address tells that it is the second one.
 const slowStart=()=>readTwice(async()=>{await null;return fetch("/api/x",{signal:signal()}).then(r=>r,()=>({status:0}));},{wait:0});
 assert.equal((await count(n=>n===1?late():reply(503),slowStart)).most,2);
});
test("a second question that runs out of time, or whose answer breaks off, is not followed by a third",async()=>{
 const limit=new AbortController(),timed=()=>readTwice(()=>fetch("/api/x",{signal:limit.signal}).then(r=>r,()=>({status:0})),{wait:0});
 assert.equal((await count(n=>{if(n===1)return reply(503);limit.abort(new DOMException("time","TimeoutError"));return late();},timed)).most,2);
 const broken=()=>readTwice(()=>fetch("/api/x").then(async r=>{try{await r.json();return {status:r.status};}catch{return {status:0};}}),{wait:0});
 assert.equal((await count(n=>n===1?reply(503):new Response("{",{status:200}),broken)).most,2);
});
test("a page that was left repeats nothing",async()=>{
 assert.equal((await count(()=>reply(503),()=>fetch("/api/x"),{leave:true})).most,1);
 const left=new AbortController();
 assert.equal((await count(()=>{left.abort();return reply(503);},()=>readTwice(()=>fetch("/api/x",{signal:left.signal}).catch(()=>({status:0})),{stopped:()=>left.signal.aborted}),{reads:{sleep:async(ms,s)=>s?.throwIfAborted()}})).most,1);
});
test("an address that is known to be away is asked once until it answers again",async()=>{
 let n=0;const {reads}=await count(()=>reply(++n<=3?503:200,{}),async()=>{await fetch("/api/x");assert.equal(n,2);await fetch("/api/x");assert.equal(n,3);await fetch("/api/x");assert.equal(n,4);});
 assert.equal(reads.state().lost,0);
});
test("a save is sent once",async()=>{assert.equal((await count(()=>reply(503),()=>fetch("/api/x",{method:"POST"}))).most,1);});
test("a read that is slow is said while it is still on its way",async()=>{
 const said=[];await count(async()=>{await new Promise(r=>setTimeout(r,30));return reply(200,{});},()=>fetch("/api/x"),{reads:{slowMs:5,onChange:s=>said.push(s.slow)}});
 assert.deepEqual(said,[1,0]);
 const {readingNote}=load("lib/steady-reads.mjs"),note=l=>readingNote(l,{waiting:0,slow:1,oldFrom:null},String);
 assert.ok(note("en"));assert.ok(note("fr"));assert.notEqual(note("en"),note("fr"));
});
