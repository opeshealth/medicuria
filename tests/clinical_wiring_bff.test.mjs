/**
 * Names of rights and commands match between the web server and clinical-core. Discharge and transfer need their own right, and a
 * facility queue that was cut short says so.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {toBffCapabilities} from "../apps/web/lib/staff-session-resolver.mjs";
import {writeAdtEncounterCommand} from "../apps/web/lib/adt-commands.mjs";
import {readFacilityTriageQueue} from "../apps/web/lib/clinical-cell.mjs";

const T="11111111-1111-4111-8111-111111111111",F="22222222-2222-4222-8222-222222222222",A="33333333-3333-4333-8333-333333333333",P="44444444-4444-4444-8444-444444444444",E="55555555-5555-4555-8555-555555555555",D="66666666-6666-4666-8666-666666666666",C="77777777-7777-4777-8777-777777777777";
const WEB="https://web.medicuria.example";
const env={MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:"https://cell.hospital.internal"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const staff=caps=>async()=>({actorId:A,tenantId:T,facilityId:F,bearer:"b".repeat(32),sessionExpiresAt:Date.now()+60000,capabilities:caps});
function cell(answer){
 const calls=[];
 return {calls,fetcher:async(url,init)=>{
  const path=new URL(url).pathname+new URL(url).search;calls.push({path,init});
  if(path==="/api/v1/facility/context")return json({facilityId:F,revision:1});
  return answer(path,init);
 }};
}
const adt=(operation,inputs)=>new Request(WEB+"/api/x",{method:"POST",headers:{origin:WEB,"content-type":"application/json",cookie:"__Host-synq_ops_csrf="+"t".repeat(40),"x-synq-ops-csrf":"t".repeat(40)},body:JSON.stringify({commandId:C,expectedRevision:3,operation,inputs})});
const send=(req,caps,c)=>writeAdtEncounterCommand(req,P,E,{env,fetcher:c.fetcher,sessionResolver:staff(caps)});
const accepted=()=>cell(()=>json({auditDigest:"d",replay:false,revision:4}));

test("the service's patient:read is the BFF's patient:view, and nothing else is renamed or added",()=>{
 assert.deepEqual(toBffCapabilities(["patient:read","encounter.provision"]),["patient:view","encounter.provision"]);
 assert.deepEqual(toBffCapabilities(["patient:read","patient:view"]),["patient:view"],"both names stay one right, so the count ceiling still holds");
 assert.deepEqual(toBffCapabilities(["encounter.provision"]),["encounter.provision"],"no read right is granted to a session without one");
});

test("discharge plan and authorization reach the service with exact inputs",async()=>{
 const c=accepted();
 assert.equal((await send(adt("encounter.submit_discharge_plan",{plan:"Line one\nLine two"}),["patient:view","encounter.write"],c)).status,200);
 const last=c.calls.at(-1);
 assert.equal(last.path,"/api/v1/clinical/patients/"+P+"/encounters/"+E+"/commands");
 assert.deepEqual(JSON.parse(last.init.body).inputs,{plan:"Line one\nLine two"});
 assert.equal((await send(adt("encounter.authorize_discharge",{authority:"Attending record 42"}),["patient:view","encounter.write","encounter.discharge.authorize"],accepted())).status,200);
});

test("authorizing discharge and accepting a transfer need their own right",async()=>{
 const none=accepted();
 assert.equal((await send(adt("encounter.authorize_discharge",{authority:"Attending record 42"}),["patient:view","encounter.write"],none)).status,404);
 assert.equal((await send(adt("encounter.accept_transfer",{}),["patient:view","encounter.write"],none)).status,404);
 assert.equal(none.calls.length,0,"refused before any upstream call");
 assert.equal((await send(adt("encounter.accept_transfer",{}),["patient:view","encounter.write","encounter.transfer.accept"],accepted())).status,200);
});

test("transfer and discharge inputs stay closed and bounded",async()=>{
 const c=accepted(),w=["patient:view","encounter.write"];
 assert.equal((await send(adt("encounter.request_transfer",{destinationId:D}),w,accepted())).status,200);
 for(const [op,inputs] of [["encounter.request_transfer",{destinationId:"not-a-uuid"}],["encounter.request_transfer",{}],["encounter.submit_discharge_plan",{plan:"   "}],["encounter.submit_discharge_plan",{plan:"x".repeat(4097)}],["encounter.authorize_discharge",{authority:"x".repeat(257)}],["encounter.authorize_discharge",{authority:"a\nb"}],["encounter.cancel_transfer",{extra:"x"}],["encounter.discharge_now",{}]])
  assert.equal((await send(adt(op,inputs),[...w,"encounter.discharge.authorize"],c)).status,400,op);
 assert.equal(c.calls.length,0);
});

const row={patientId:P,caseId:E,stage:"WAITING",revision:2,station:null,assignee:null,arrivedAt:"2026-11-09T10:00:00Z",paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:null,paymentState:null,paymentCheckedAt:null};
const queueReq=q=>new Request(WEB+"/api/clinical/triage/facility-queue"+q);
const QUEUE=["patient:view","triage:read"];
test("facility queue passes the row's patient through and keeps truncation honest",async()=>{
 const c=cell(()=>json({items:[row],truncated:true}));
 const r=await readFacilityTriageQueue(queueReq("?view=FACILITY_QUEUE"),{env,fetcher:c.fetcher,sessionResolver:staff(QUEUE)});
 assert.equal(r.status,200);
 const b=await r.json();
 assert.equal(b.items[0].patientId,P);assert.equal(b.truncated,true);
 assert.equal(c.calls.at(-1).path,"/api/v1/triage/facility-queue?view=FACILITY_QUEUE");
});
test("facility queue says how many patients the consent check gave no answer about, as a number only",async()=>{
 const read=extra=>readFacilityTriageQueue(queueReq("?view=FACILITY_QUEUE"),{env,fetcher:cell(()=>json({items:[],truncated:false,...extra})).fetcher,sessionResolver:staff(QUEUE)});
 const told=await read({consentUnanswered:2});assert.equal(told.status,200);assert.equal((await told.json()).consentUnanswered,2);
 assert.equal("consentUnanswered" in await (await read({})).json(),false);
 for(const bad of [0,-1,1.5,"2",null,[P]])assert.equal((await read({consentUnanswered:bad})).status,503);
});
test("a list of signed cases carries the visit reason and where each patient stands; a standing of another shape is refused",async()=>{
 const read=async extra=>readFacilityTriageQueue(queueReq("?view=AWAITING_PRIORITY"),{env,fetcher:cell(()=>json({items:[{...row,...extra}],truncated:false})).fetcher,sessionResolver:staff(QUEUE)});
 const standing={handoff:{outcome:"QUEUED",pointId:E},ticketState:"WAITING"};
 const r=await read({visitReason:"Synthetic cough",standing});
 assert.equal(r.status,200);const [item]=(await r.json()).items;
 assert.equal(item.visitReason,"Synthetic cough");assert.deepEqual(item.standing,standing);
 assert.equal((await read({visitReason:null,standing:null})).status,200,"not recorded, and not readable");
 for(const bad of [{standing:{}},{standing:{handoff:{outcome:"QUEUED",pointId:E},ticketState:null}},{visitReason:"x".repeat(201)},{visitReason:3}])assert.equal((await read(bad)).status,503,JSON.stringify(bad));
});
test("facility queue refuses bad queries, missing rights and malformed source rows",async()=>{
 const c=cell(()=>json({items:[],truncated:false}));
 for(const q of ["","?view=CASE_HISTORY","?view=STATION_QUEUE","?view=FACILITY_QUEUE&patientId="+P,"?view=FACILITY_QUEUE&view=SAFETY_HOLDS"])
  assert.equal((await readFacilityTriageQueue(queueReq(q),{env,fetcher:c.fetcher,sessionResolver:staff(QUEUE)})).status,400,q);
 assert.equal(c.calls.length,0);
 assert.equal((await readFacilityTriageQueue(queueReq("?view=FACILITY_QUEUE"),{env,fetcher:c.fetcher,sessionResolver:staff(["patient:view"])})).status,404);
 assert.equal((await readFacilityTriageQueue(queueReq("?view=FACILITY_QUEUE"),{env,fetcher:c.fetcher,sessionResolver:staff(["patient:view","triage:queue"])})).status,404,"the queue operator permission alone does not read the list: triage:read is needed");
 assert.equal((await readFacilityTriageQueue(queueReq("?view=FACILITY_QUEUE"),{env,fetcher:c.fetcher,sessionResolver:staff(["triage:read"])})).status,404,"reading the list also needs patient:view");
 const bad=cell(()=>json({items:[{...row,extra:"x"}],truncated:false}));
 assert.equal((await readFacilityTriageQueue(queueReq("?view=FACILITY_QUEUE"),{env,fetcher:bad.fetcher,sessionResolver:staff(QUEUE)})).status,503);
});
