// The emergency list, the triage queue and the patient's record say the same thing about one patient (demo faults of 22 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseQueue} from "../apps/web/lib/dashboards/triage.mjs";
import {saidAtReception} from "../apps/web/lib/triage/waiting-arrivals.mjs";
import {BEING_TRIAGED,WAITS_DOCTOR,readOrders,ordersGap,stepWords,triageStepOf} from "../apps/web/lib/triage/emergency-record.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const ED="apps/web/components/dashboards/triage/emergency/";
const C="11111111-1111-4111-8111-111111111111",P="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const row=(stage,extra={})=>({caseId:C,patientId:P,stage,arrivedAt:"2026-12-22T08:00:00Z",emergency:false,firstLook:null,safetyHold:false,paused:false,...extra});

test("what the patient came for, sent with the queue, reaches the list",()=>{
 const one=extra=>parseQueue({items:[row("WAITING",extra)],truncated:false})[0].concern;
 assert.equal(one({visitReason:"Fever for three days"}),"Fever for three days");
 assert.equal(one({visitReason:null}),null);assert.equal(one({}),null);
 const list=read(ED+"EdScreens.tsx"),queue=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");
 assert.match(list,/<Wait key="t" r=\{r\}\/>,r\.concern\?\?"—"/);assert.match(list,/durationText\(waitMinutes\(r\.arrivedAt,now\),L\),r\.concern\?\?"—"/);
 assert.match(queue,/r\.visitReason/);assert.doesNotMatch(queue,/saidNotSent/);
});
test("the words given at reception are found again once the arrival has its triage case",()=>{
 const all=[{arrivalId:C,bookingReason:"Chest pain"},{arrivalId:P,answers:[{value:"YES"}]}];
 assert.deepEqual(saidAtReception(all,C),{en:"Chest pain",fr:"Chest pain"});
 assert.equal(saidAtReception(all,P).en,null);assert.equal(saidAtReception([],C).en,null);
});
test("a signed patient is counted as waiting for the doctor, not as being triaged",()=>{
 assert.deepEqual([...BEING_TRIAGED],["ASSESSING"]);
 for(const s of ["ASSESSED","PRIORITIZED","ASSIGNED"])assert.ok(WAITS_DOCTOR.includes(s),s);
 const list=read(ED+"EdScreens.tsx");
 assert.match(list,/id:"doctor",label:t\.cDoctor,n:q4\(queue\.filter\(r=>WAITING_DOCTOR\.has\(r\.stage\)\)/);
 assert.match(list,/chip==="doctor"\?WAITING_DOCTOR\.has/);
});
test("the record offers the step the patient is at, on the screen that does it",()=>{
 const at=(stage,x)=>{const s=triageStepOf(row(stage,x));return s&&s.step+"/"+s.screen;};
 assert.equal(at("ARRIVED"),"firstLook/queue");
 assert.equal(at("ARRIVED",{firstLook:"NO_EMERGENCY_SIGNS"}),"enqueue/queue");
 assert.equal(at("WAITING",{firstLook:"NO_EMERGENCY_SIGNS"}),"call/queue");
 assert.equal(at("CALLED"),"start/assess");assert.equal(at("ASSESSING"),"continue/assess");
 assert.equal(at("CALLED",{safetyHold:true}),"held/queue");
 for(const s of ["ASSESSED","PRIORITIZED","ASSIGNED","HANDED_OVER","CLOSED"])assert.equal(triageStepOf(row(s)),null,s);
 assert.equal(triageStepOf(row("ASSESSED",{safetyHold:true})),null);
 for(const s of ["firstLook","enqueue","call","start","continue","held"]){assert.ok(stepWords(s,"en"));assert.notEqual(stepWords(s,"en"),stepWords(s,"fr"));}
 assert.doesNotMatch(read(ED+"EdCase.tsx"),/Open the triage screen/);
 assert.match(read("apps/web/components/triage/TriageAssessmentWorkspace.tsx"),/data-m03-next-step=\{/);
});
test("orders: a refusal, an ended session and a failed read each have their own words",()=>{
 const rows=[{id:1}],parse=b=>Array.isArray(b?.items)?rows:null;
 assert.equal(readOrders(403,null,parse).state,"denied");assert.equal(readOrders(404,null,parse).state,"denied");
 assert.equal(readOrders(401,null,parse).state,"signIn");assert.equal(readOrders(503,null,parse).state,"failed");assert.equal(readOrders(0,null,parse).state,"failed");
 assert.equal(readOrders(200,{},parse).state,"failed");
 assert.deepEqual(readOrders(200,{items:[]},parse),{state:"ready",rows,missing:[]});
 for(const lang of ["en","fr"]){
  const w=["denied","signIn","failed"].map(state=>ordersGap({state,rows:[],missing:[]},lang).why);
  assert.equal(new Set(w).size,3);for(const x of w)assert.doesNotMatch(x,/, or your role| ou votre rôle/);
  assert.equal(ordersGap({state:"ready",rows:[],missing:[]},lang),null);
 }
});
test("orders: a kind the job may not read is named, never shown as none",()=>{
 const v=readOrders(200,{items:[],unavailable:[{kind:"lab",reason:"forbidden"},{kind:"imaging",reason:"module_not_authorized"}]},()=>[]);
 const w=ordersGap(v,"en").why;
 assert.match(w,/laboratory[^.]*your job may not read/i);assert.match(w,/imaging[^.]*not switched on/i);assert.doesNotMatch(w,/medicines/i);
});
