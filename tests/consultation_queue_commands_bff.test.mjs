// The consultation queue BFF for the first delivery (triage → doctor's queue → consultation): a ticket action may carry a command id,
// the list may be limited to the caller's own consultations in progress, and the new answer fields and refusals reach the screen.
// Synthetic transport only: clinical-core's own behaviour is proven by its PostgreSQL integration tests and the contract test.
import test from "node:test";
import assert from "node:assert/strict";
import {consultation,upstream} from "../apps/web/lib/consultation-bff.mjs";

const T="11111111-1111-4111-8111-111111111111",F="22222222-2222-4222-8222-222222222222",A="33333333-3333-4333-8333-333333333333";
const ENTRY="44444444-4444-4444-8444-444444444444",VISIT="55555555-5555-4555-8555-555555555555",COMMAND="6a6b6c6d-6666-4666-8666-66666666abcd",POINT="77777777-7777-4777-8777-777777777777";
const WEB="https://web.medicuria.example",CELL="https://cell.hospital.internal",CSRF="c".repeat(43);
const env={MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:CELL};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const sessionResolver=async()=>({actorId:A,tenantId:T,facilityId:F,bearer:"b".repeat(32),sessionExpiresAt:Date.now()+60000,capabilities:["facility:view"]});
// The cell answers the facility-context check every admission makes; only queue calls are recorded.
function cell(answer){
 const calls=[];
 return {calls,fetcher:async(url,init)=>{
  const u=new URL(url);
  if(u.pathname==="/api/v1/facility/context")return json({facilityId:F,revision:1});
  calls.push({path:u.pathname+u.search,method:init.method,body:init.body===undefined?null:JSON.parse(init.body)});
  return answer(u.pathname+u.search,init);
 }};
}
const QUEUE=WEB+"/api/clinical/triage/consultation/queue";
const read=(query,c)=>consultation(new Request(QUEUE+query),["queue"],{env,fetcher:c.fetcher,sessionResolver});
const post=(segments,body,c,headers={})=>consultation(new Request(QUEUE+segments.slice(1).map(s=>"/"+s).join(""),{method:"POST",
 headers:{origin:WEB,"content-type":"application/json",cookie:"__Host-synq_ops_csrf="+CSRF,"x-synq-ops-csrf":CSRF,...headers},body:JSON.stringify(body)}),segments,{env,fetcher:c.fetcher,sessionResolver});
const started={entryId:ENTRY,state:"IN_CONSULTATION",revision:3,encounterId:VISIT,replay:false};

test("the list may be limited to the caller's own consultations in progress, and to nothing else",()=>{
 assert.equal(upstream("GET",["queue"],"scope=mine-in-consultation"),"/api/v1/triage/consultation-queue?scope=mine-in-consultation");
 assert.equal(upstream("GET",["queue"],"pointId="+POINT),"/api/v1/triage/consultation-queue?pointId="+POINT);
 for(const query of ["scope=all","scope=","scope=mine-in-consultation&pointId="+POINT,"pointId="+POINT+"&scope=mine-in-consultation","scope=mine-in-consultation&scope=mine-in-consultation","scope=MINE-IN-CONSULTATION"])
  assert.equal(upstream("GET",["queue"],query),null,query);
 assert.equal(upstream("POST",["queue"],"scope=mine-in-consultation"),null);
 assert.equal(upstream("GET",["queue",ENTRY,"triage"],"scope=mine-in-consultation"),null);
});

test("the caller's own consultations are read from clinical-core and returned whole, with who started each and its visit",async()=>{
 const page={entries:[{entryId:ENTRY,patientId:T,pointId:POINT,state:"IN_CONSULTATION",revision:3,encounterId:VISIT,startedBy:A,triageCaseId:null}],assignedPoints:1,hidden:0,truncated:false};
 const c=cell(()=>json(page));
 const r=await read("?scope=mine-in-consultation",c);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),page);
 assert.deepEqual(c.calls,[{path:"/api/v1/triage/consultation-queue?scope=mine-in-consultation",method:"GET",body:null}]);
});

test("a full list of 100 tickets with long names and reasons reaches the screen, for the own list and for the queue",async()=>{
 const id=n=>"44444444-4444-4444-8444-"+String(n).padStart(12,"0"),long="Synthétique ".repeat(25);
 const page={entries:Array.from({length:100},(_,n)=>({entryId:id(n),patientId:id(n+1000),pointId:POINT,pointNameEn:long,pointNameFr:long,state:"IN_CONSULTATION",revision:3,encounterId:id(n+2000),reasonForVisit:long,pausedReason:long})),assignedPoints:1,hidden:0,truncated:true};
 assert.ok(JSON.stringify(page).length>99999,"larger than the old limit");
 for(const query of ["?scope=mine-in-consultation",""]){
  const r=await read(query,cell(()=>json(page)));
  assert.equal(r.status,200,query);assert.equal((await r.json()).entries.length,100);
 }
});

test("any other scope value is refused with 400 before clinical-core is asked",async()=>{
 for(const query of ["?scope=all","?scope=","?scope=mine-in-consultation&pointId="+POINT,"?pointId="+POINT+"&scope=mine-in-consultation","?scope=MINE-IN-CONSULTATION"]){
  const c=cell(()=>json({entries:[]}));
  const r=await read(query,c);
  assert.equal(r.status,400,query);
  assert.deepEqual(await r.json(),{status:400,code:"invalid_request"},query);
  assert.deepEqual(c.calls,[],query);
 }
});

test("a ticket action carries its command id to clinical-core unchanged, and the answer keeps the visit and the replay mark",async()=>{
 const body={action:"START",expectedRevision:2,commandId:COMMAND};
 const c=cell(()=>json({...started,replay:true}));
 const r=await post(["queue",ENTRY],body,c);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{...started,replay:true});
 assert.deepEqual(c.calls,[{path:"/api/v1/triage/consultation-queue/"+ENTRY,method:"POST",body}]);
});

test("a ticket action without a command id is forwarded as before, and a null visit stays null",async()=>{
 const body={action:"START",expectedRevision:2};
 const c=cell(()=>json({...started,encounterId:null}));
 const r=await post(["queue",ENTRY],body,c);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{...started,encounterId:null});
 assert.deepEqual(c.calls[0].body,body);
});

test("a command id that is not a lower-case UUID is refused with 400 before clinical-core is asked",async()=>{
 for(const commandId of ["x",COMMAND.toUpperCase(),"",7,null,[COMMAND],{id:COMMAND}]){
  const c=cell(()=>json(started));
  const r=await post(["queue",ENTRY],{action:"START",expectedRevision:2,commandId},c);
  assert.equal(r.status,400,JSON.stringify(commandId));
  assert.deepEqual(await r.json(),{status:400,code:"invalid_request"});
  assert.deepEqual(c.calls,[]);
 }
});

test("the refusals a screen acts on keep their code: a reused command id, a changed ticket, a patient in consultation or already seen",async()=>{
 for(const code of ["command_id_reused","stale_revision","state_conflict","in_consultation","already_consulted"]){
  const c=cell(()=>json({status:409,code},409));
  const r=await post(code==="in_consultation"||code==="already_consulted"?["queue"]:["queue",ENTRY],{action:"START",expectedRevision:2,commandId:COMMAND},c);
  assert.equal(r.status,409,code);
  assert.deepEqual(await r.json(),{status:409,code},code);
 }
});

test("sending a patient who is waiting elsewhere answers 200 with the move mark",async()=>{
 const moved={entryId:ENTRY,created:false,state:"WAITING",moved:true};
 const r=await post(["queue"],{patientId:T,pointId:POINT,source:"TRIAGE"},cell(()=>json(moved)));
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),moved);
});

test("origin and CSRF checks on a ticket action are unchanged by the command id",async()=>{
 const body={action:"START",expectedRevision:2,commandId:COMMAND};
 const c=cell(()=>json(started));
 const otherOrigin=await post(["queue",ENTRY],body,c,{origin:"https://evil.example"});
 assert.equal(otherOrigin.status,403);assert.equal((await otherOrigin.json()).code,"origin_denied");
 const noToken=await post(["queue",ENTRY],body,c,{"x-synq-ops-csrf":"d".repeat(43)});
 assert.equal(noToken.status,403);assert.equal((await noToken.json()).code,"csrf_denied");
 const wrongType=await post(["queue",ENTRY],body,c,{"content-type":"text/plain"});
 assert.equal(wrongType.status,415);
 assert.deepEqual(c.calls,[]);
});
