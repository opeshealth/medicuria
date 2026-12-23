// Marked records: the one question of the web app, who asks it, and what the service keeps (clinical-core V1332).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ASK_HEADER,QUIET_MS,createReasonReads,reasonPatient} from "../apps/web/lib/restricted-records/record-reason.mjs";
import {policy,upstreamRoute,validSegments} from "../apps/web/lib/restricted-records/proxy-policy.ts";
import {MARK_REASONS,OPEN_REASONS,OTHER,TEXT,reasonWords} from "../apps/web/lib/restricted-records/words.ts";
import {handleAllergyRequest,upstream} from "../apps/web/lib/allergies/allergy-bff.mjs";
import {safeFetch} from "../apps/web/lib/clinical-cell.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",SITE="https://hospital.test";
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const required=p=>json(409,{status:409,code:"reason_required",patientId:p});
/** Records answer 409 until a reason was given for their patient. */
function rig({answer=()=>true,...options}={}){
 const calls=[],asked=[],back=[],given=new Set();
 const reads=createReasonReads({origin:SITE,onRecorded:g=>back.push(g),...options,
  fetch:async(input,init)=>{const url=String(input?.url??input);calls.push([url,init?.method??input?.method??"GET",init?.signal]);init?.signal?.throwIfAborted();const p=url.includes(B)?B:A;return given.has(p)?json(200,{of:p}):required(p);},
  ask:async p=>{asked.push(p);const ok=await answer(p);if(ok)given.add(p);return ok;}});
 return {fetch:reads.fetch,calls,asked,back};
}
test("the reason is asked once for all parts of a record, then every part is read again",async()=>{
 const r=rig(),all=await Promise.all(["lab","imaging","nursing"].map(m=>r.fetch("/api/"+m+"/proxy/patients/"+A)));
 assert.deepEqual(all.map(x=>x.status),[200,200,200]);assert.deepEqual(r.asked,[A]);assert.equal(r.calls.length,6);assert.deepEqual(r.back,[false]);
 await r.fetch("/api/lab/proxy/patients/"+B);assert.deepEqual(r.asked,[A,B]);
});
test("a write is never repeated, and other answers and other sites pass untouched",async()=>{
 const r=rig();
 assert.equal((await r.fetch("/api/lab/proxy/x/"+A,{method:"POST",body:"{}"})).status,409);
 assert.equal((await r.fetch("https://elsewhere.test/api/x/"+A)).status,409);
 assert.deepEqual(r.asked,[]);assert.equal(r.calls.length,2);
 const other=createReasonReads({origin:SITE,ask:()=>assert.fail("asked"),fetch:async()=>json(409,{status:409,code:"stale_revision",patientId:A})});
 assert.deepEqual(await (await other.fetch("/api/x")).json(),{status:409,code:"stale_revision",patientId:A});
 assert.equal(reasonPatient(409,{code:"reason_required",patientId:"x"}),null);assert.equal(reasonPatient(403,{code:"reason_required",patientId:A}),null);
});
test("Not now gives the refusal back, and the question returns on another page or when the person acts again",async()=>{
 let at="/one",time=0,pressed=false;
 const r=rig({answer:()=>false,place:()=>at,pressed:()=>pressed,now:()=>time});
 const first=await r.fetch("/api/lab/proxy/"+A);assert.equal(first.status,409);assert.equal((await first.json()).code,"reason_required");
 await r.fetch("/api/lab/proxy/"+A);pressed=true;await r.fetch("/api/lab/proxy/"+A);assert.equal(r.asked.length,1,"a quiet refresh, or the click that said no, does not ask");
 time=QUIET_MS+1;await r.fetch("/api/lab/proxy/"+A);assert.equal(r.asked.length,2);
 pressed=false;at="/two";await r.fetch("/api/lab/proxy/"+A);assert.equal(r.asked.length,3);
});
test("a time limit does not end the question; leaving the page does",async()=>{
 const limit=new AbortController(),r=rig({answer:async()=>{limit.abort(new DOMException("late","TimeoutError"));return true;}});
 assert.equal((await r.fetch("/api/lab/proxy/"+A,{signal:limit.signal})).status,200);assert.notEqual(r.calls[1][2],limit.signal);
 const left=new AbortController();let say;
 const q=rig({answer:()=>new Promise(f=>{say=f;})}),waiting=q.fetch("/api/lab/proxy/"+A,{signal:left.signal});
 await new Promise(f=>setTimeout(f,5));left.abort();await assert.rejects(waiting,{name:"AbortError"});
 say(true);await new Promise(f=>setTimeout(f,5));assert.deepEqual(q.back,[true],"the page is told that a part of it stopped waiting");
});
test("the web server asks on its own readings, and a browser cannot switch it off",async()=>{
 for(const m of ["lab","imaging","diagnoses","nursing"]){
  const s=read("apps/web/app/api/"+m+"/proxy/[...segments]/route.ts");
  assert.match(s,/if\(method==="GET"\)Object\.assign\(headers,ASK_HEADER\)/,m);assert.doesNotMatch(s,/headers\.get\("x-record-reason/i,m);
 }
 const seen=[],fetcher=async(u,init)=>{seen.push(init.headers["X-Record-Reason"]);return required(A);};
 const res=await upstream("https://cell.hospital.org","/x","b".repeat(20),fetcher,{method:"GET"});
 assert.equal(res.status,409);assert.deepEqual(await res.json(),{status:409,code:"reason_required",patientId:A});
 await upstream("https://cell.hospital.org","/x","b".repeat(20),fetcher,{method:"POST",body:{}});assert.deepEqual(seen,["ask",undefined]);
 assert.deepEqual(await safeFetch("https://cell.hospital.org","/x","b",fetcher,{extraHeaders:ASK_HEADER,refusalCodes:["reason_required"]}),{status:409,code:"reason_required"});
 assert.equal(typeof handleAllergyRequest,"function");
 assert.match(read("apps/web/lib/steady-reads-browser.ts"),/window\.fetch=withReasons\(reads\.fetch\)/);assert.match(read("apps/web/app/layout.tsx"),/<RecordReasonDialog\/>/);
});
test("only the agreed routes pass the proxy",()=>{
 assert.ok(policy("GET","records")&&policy("GET","settings")&&policy("POST","settings")&&policy("GET",A+"/openings")&&policy("POST",A+"/mark")&&policy("POST",A+"/reasons"));
 for(const [m,p] of [["POST","records"],["GET",A+"/mark"],["GET",A+"/reasons"],["POST",A+"/openings"],["GET","../x"]])assert.equal(policy(m,p),false,m+p);
 assert.equal(upstreamRoute("records"),"/api/v1/clinical/restricted-records");assert.equal(upstreamRoute(A+"/mark"),"/api/v1/clinical/restricted-records/"+A+"/mark");assert.equal(upstreamRoute("x"),null);
 assert.equal(validSegments(["..","x"]),false);
});
test("every reason and text is in English and French, and each code is one the service accepts",()=>{
 for(const r of [...OPEN_REASONS,...MARK_REASONS]){assert.match(r.code,/^[A-Z][A-Z0-9_]{2,63}$/);assert.ok(r.words.en&&r.words.fr);assert.equal(reasonWords(r.code,"fr"),r.words.fr);}
 assert.match(OTHER,/^[A-Z_]+$/);assert.deepEqual(Object.keys(TEXT.en),Object.keys(TEXT.fr));
});
test("the service: every reading passes the check, lists and services are given without a question, and only the privacy officer marks",()=>{
 const J="services/clinical-core/src/main/java/org/medicuria/";
 assert.match(read(J+"persistence/RecordReadAudit.java"),/RestrictedRecords\.opened\(/);
 for(const h of ["longitudinal/LongitudinalHttpHandler","allergy/AllergyHttpHandler","medication/MedicationHttpHandler","nursing/NursingHttpHandler","facility/DiagnosisHttpHandler","imaging/ImagingHttpHandler","laboratory/LabHttpHandler"])
  assert.match(read(J+h+".java"),/catch ?\((org\.medicuria\.persistence\.)?RecordReasonRequired /,h);
 assert.match(read(J+"allergy/AllergyHttpHandler.java"),/withoutAsking/);
 const holders=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>/[|,]record:restrict(,|$)/.test(l)).map(l=>l.split("|")[0]);
 assert.deepEqual(holders,["privacyreviewer"]);
 const settings=JSON.parse(read("registers/facility-settings.d/restricted-records.json"));
 assert.deepEqual(settings.map(s=>s.default),[true,12]);
});
