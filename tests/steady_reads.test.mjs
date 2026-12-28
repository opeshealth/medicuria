// Staff lists on a short failure: read again quietly, never a write, never an empty list, and heal without a press.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {KEEP_LAST_MS,PAUSES_MS,createSteadyReads,keepLast,readingNote} from "../apps/web/lib/steady-reads.mjs";

const json=(status,body={},headers={})=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json",...headers}});
/** Answers in order (a function is called, so it may throw); the last one is repeated. Pauses are written down, not waited for. */
function rig(answers,options={}){
 const calls=[],pauses=[],back=[];let time=1_000_000;
 const reads=createSteadyReads({
  fetch:async(input,init)=>{calls.push([String(input?.url??input),init?.method??"GET"]);const a=answers[Math.min(calls.length,answers.length)-1];return typeof a==="function"?a():a.clone();},
  origin:"https://hospital.test",now:()=>time,random:()=>0.5,
  sleep:async(ms,signal)=>{pauses.push(ms);time+=ms;options.onSleep?.(pauses.length);signal?.throwIfAborted();},
  later:options.later??(()=>0),onBack:()=>back.push(time),online:options.online,
 });
 return {reads,calls,pauses,back};
}
const cut=()=>{throw new TypeError("Failed to fetch");};

test("a read that fails for a moment is asked again and its answer is given",async()=>{
 for(const first of [json(502),json(503),json(504),cut]){
  const r=rig([first,json(200,{items:[1]})]);
  const res=await r.reads.fetch("/api/beds/proxy/occupancy");
  assert.equal(res.status,200);assert.deepEqual(await res.json(),{items:[1]});assert.equal(r.calls.length,2);
 }
});
test("too many requests is not repeated in front of the person",async()=>{
 const r=rig([json(429)]);assert.equal((await r.reads.fetch("/api/x")).status,429);assert.equal(r.calls.length,1);
});
test("a read is repeated once; then the failure itself is given, never an empty list",async()=>{
 const r=rig([json(503,{error:"clinical_unavailable"})]);
 const res=await r.reads.fetch("/api/beds/proxy/occupancy");
 assert.equal(res.status,503);assert.deepEqual(await res.json(),{error:"clinical_unavailable"});
 assert.equal(r.calls.length,PAUSES_MS.length+1);
 assert.equal(r.calls.length,2);assert.equal(r.pauses.length,1);
 await assert.rejects(rig([cut]).reads.fetch("/api/beds/proxy/occupancy"),TypeError);
});
test("a write is sent once, whatever happens",async()=>{
 for(const method of ["POST","PUT","PATCH","DELETE","post"]){const r=rig([json(503)]);assert.equal((await r.reads.fetch("/api/beds/proxy/x",{method})).status,503);assert.equal(r.calls.length,1);}
 const r=rig([json(503)]);await r.reads.fetch(new Request("https://hospital.test/api/x",{method:"POST",body:"{}"}));assert.equal(r.calls.length,1);
});
test("a refusal, a wrong address, a fault and a module that is off are answers: asked once",async()=>{
 for(const a of [json(401),json(403),json(404),json(422),json(500),json(503,{code:"module_not_authorized"}),json(503,{error:"grant_admin_not_configured"})]){
  const r=rig([a]);assert.equal((await r.reads.fetch("/api/x")).status,a.status);assert.equal(r.calls.length,1);assert.equal(r.reads.state().lost,0);
 }
});
test("the portal's bills that nobody connected are answered at once; a short failure at the cashier is asked again",async()=>{
 const off=json(503,{error:"billing_unavailable"}),patient=rig([off]),cashier=rig([off]);
 assert.equal((await patient.reads.fetch("/api/patient-portal/patient/bills")).status,503);assert.equal(patient.calls.length,1);
 await cashier.reads.fetch("/api/billing-and-cashier/proxy/bills");assert.ok(cashier.calls.length>1);
});
test("other sites, pages and the sign-in are left alone",async()=>{
 for(const url of ["https://other.test/api/x","/workforce/nurse","/api/operations/auth/screen-lock"]){const r=rig([json(503)]);await r.reads.fetch(url);assert.equal(r.calls.length,1,url);}
});
test("Retry-After is honoured; a long one is not waited for in front of the person",async()=>{
 const r=rig([json(503,{}, {"Retry-After":"3"}),json(200)]);await r.reads.fetch("/api/x");assert.equal(r.pauses[0],3000);
 const long=rig([json(429,{}, {"Retry-After":"120"})]);assert.equal((await long.reads.fetch("/api/x")).status,429);assert.equal(long.calls.length,1);
});
test("a page that is left stops asking; a caller whose own time is up gets the last answer",async()=>{
 const c=new AbortController(),r=rig([json(503)],{onSleep:()=>c.abort()});
 await assert.rejects(r.reads.fetch("/api/x",{signal:c.signal}),{name:"AbortError"});assert.equal(r.calls.length,1);assert.equal(r.reads.state().waiting,0);
 const d=new AbortController(),late=rig([json(503)],{onSleep:()=>d.abort(new DOMException("time","TimeoutError"))});
 assert.equal((await late.reads.fetch("/api/x",{signal:d.signal})).status,503);
});
test("offline is said at once",async()=>{
 const r=rig([cut],{online:()=>false});await assert.rejects(r.reads.fetch("/api/x"));assert.equal(r.calls.length,1);
});
test("after the message the page keeps asking for one lost read and tells the lists when it answers",async()=>{
 const due=[];const answers=[...Array(PAUSES_MS.length+2).fill(json(503)),json(200)];
 const r=rig(answers,{later:(run,ms)=>due.push([run,ms])});
 await r.reads.fetch("/api/x");assert.equal(r.reads.state().lost,1);assert.equal(due.length,1);
 await due[0][0]();assert.equal(r.back.length,0);assert.equal(due.length,2);assert.ok(due[1][1]>due[0][1]);
 await due[1][0]();assert.equal(r.back.length,1);assert.equal(r.reads.state().lost,0);assert.equal(due.length,2,"stops when all is well");
});
test("while a list is read again the last good one stays, marked with its time, and only for a short while",()=>{
 const good={phase:"ready",rows:[{id:1}]},lost={phase:"unavailable"};
 assert.deepEqual(keepLast(good,lost,1000,2000),{...good,oldFrom:1000});
 assert.equal(keepLast(good,lost,1000,1001+KEEP_LAST_MS),lost);
 assert.equal(keepLast(undefined,lost,undefined,2000),lost);
 for(const phase of ["denied","login","off","ready","empty"]){const next={phase};assert.equal(keepLast(good,next,1000,2000),next);}
});
test("the note is said in English and French, with the time of old lists",()=>{
 assert.equal(readingNote("en",{waiting:0,oldFrom:null},String),null);
 for(const lang of ["en","fr"]){assert.ok(readingNote(lang,{waiting:1,oldFrom:null},String));assert.match(readingNote(lang,{waiting:0,oldFrom:855},String),/855/);}
 assert.notEqual(readingNote("en",{waiting:1,oldFrom:null},String),readingNote("fr",{waiting:1,oldFrom:null},String));
});
test("it is in place on every page and the nurse workspace keeps its last good lists",()=>{
 const web=f=>fs.readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
 assert.match(web("app/layout.tsx"),/<SteadyReads\/>/);
 assert.match(web("lib/app-shell/auto-refresh.ts"),/READS_BACK/);
 const nurse=web("components/dashboards/nurse/NurseDashboard.tsx");
 assert.match(nurse,/keepLast\(/);assert.match(nurse,/useOldLists\(/);
});
test("a sign-out, a refusal and a module that is off are said as such, not as a list that could not be read",async()=>{
 const {whyUnread}=await import("../apps/web/lib/dashboards/nurse.mjs");
 const why=(status,error="x")=>whyUnread({ok:false,status,error});
 assert.deepEqual([why(401),why(403),why(503,"module_not_authorized"),why(503),why(0),whyUnread({ok:true,status:200})],["login","denied","off","unavailable","unavailable","unavailable"]);
});
