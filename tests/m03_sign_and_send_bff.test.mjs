// Nurse side of the first delivery (triage → doctor's queue): the web BFF for "sign and send".
// Contract: contracts/openapi/medicuria-triage-to-consultation-v1.json, operation sendTriageCommand, action ASSESSMENT_ATTEST
// (optional `reference` = consultation point; answer member `handoff`). Synthetic transport only; the rules stay with clinical-core.
import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {parseTriageCommand,writeTriageCommand} from "../apps/web/lib/triage-connected.mjs";
import {readFacilityTriageQueue} from "../apps/web/lib/clinical-cell.mjs";

const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333",
 patient="44444444-4444-4444-8444-444444444444",kase="55555555-5555-4555-8555-555555555555",cmdId="77777777-7777-4777-8777-777777777777",point="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WEB="https://staff.examplehospital.cm";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:WEB};
const stamp=Date.now(),token="VerifiedOpaqueToken1234567890",digest="a".repeat(64);
const cookie=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:token,issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env,now:stamp});
const NURSE=["triage:read","triage:assess","triage:sign","triage:queue","triage:handover"];
const req=(body,caps=NURSE)=>new Request(WEB+"/api/clinical/triage/commands/x/y",{method:"POST",
 headers:{"Content-Type":"application/json",origin:WEB,cookie:STAFF_COOKIE+"="+cookie(caps)+"; __Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)},body:JSON.stringify(body)});
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const upstream=(calls,answer)=>async(url,init)=>{calls.push({url,init});return url.endsWith("/api/v1/facility/context")?json({facilityId:facility,revision:2}):answer.clone();};
const sign=(o={})=>({screen:"M03-S03",commandId:cmdId,expectedRevision:7,action:"ASSESSMENT_ATTEST",...o});
const receipt=(o={})=>({revision:8,eventDigest:digest,replay:false,...o});
const answerTo=async(body,up,caps=NURSE)=>{const calls=[];const r=await writeTriageCommand(req(body,caps),patient,kase,{env,fetcher:upstream(calls,up)});return {r,calls,body:await r.json()};};

test("signing may name a consultation point, and only signing from the assessment screen may",()=>{
 assert.deepEqual(parseTriageCommand(sign({reference:point})),{commandId:cmdId,expectedRevision:7,action:"ASSESSMENT_ATTEST",reference:point});
 assert.deepEqual(parseTriageCommand(sign()),{commandId:cmdId,expectedRevision:7,action:"ASSESSMENT_ATTEST"},"signing without a point is unchanged");
 assert.equal(parseTriageCommand(sign({reference:"room-1"})),null,"the point is an identifier, never a name");
 assert.equal(parseTriageCommand(sign({reference:point.toUpperCase()})),null);
 assert.equal(parseTriageCommand(sign({reference:null})),null);
 assert.equal(parseTriageCommand(sign({reference:point,text:"x"})),null);
 assert.equal(parseTriageCommand(sign({reference:point,pointId:point})),null);
 assert.equal(parseTriageCommand(sign({action:"ASSESSMENT_BEGIN",reference:point})),null,"no other assessment step takes a reference");
 assert.equal(parseTriageCommand(sign({screen:"M03-S01",reference:point})),null);
});

test("sign and send is forwarded exactly; without the right to send, nothing reaches the service",async()=>{
 const sent=await answerTo(sign({reference:point}),json(receipt({handoff:{outcome:"QUEUED",pointId:point}})));
 assert.equal(sent.r.status,200);
 const post=sent.calls.find(c=>c.init.method==="POST");
 assert.equal(post.url,"https://clinical.examplehospital.cm/api/v1/triage/patients/"+patient+"/cases/"+kase+"/commands");
 assert.deepEqual(JSON.parse(post.init.body),{commandId:cmdId,expectedRevision:7,action:"ASSESSMENT_ATTEST",reference:point});
 for(const caps of [["triage:read","triage:sign","triage:queue"],["triage:read","triage:sign","triage:handover"]])
  assert.equal((await answerTo(sign({reference:point}),json(receipt({handoff:{outcome:"QUEUED",pointId:point}})),caps)).r.status,200,caps.join(" "));
 const signer=["triage:read","triage:assess","triage:sign"];
 const refused=await answerTo(sign({reference:point}),json(receipt()),signer);
 assert.equal(refused.r.status,404);assert.equal(refused.body.code,"not_found","refused like any other missing right on this path");
 assert.ok(!refused.calls.some(c=>c.init.method==="POST"),"nothing was signed");
 assert.equal((await answerTo(sign(),json(receipt({handoff:{outcome:"NONE",pointId:null}})),signer)).r.status,200,"a signer who may not send still signs");
});

test("the answer carries the handoff as the service gave it, also on a replay",async()=>{
 for(const handoff of [{outcome:"QUEUED",pointId:point},{outcome:"HELD",pointId:point,waitingReason:"AWAITING_PAYMENT"},{outcome:"HELD",pointId:point,waitingReason:"AWAITING_VITALS"},{outcome:"HELD",pointId:point,waitingReason:"AWAITING_TRIAGE"},{outcome:"NONE",pointId:null}]){
  const a=await answerTo(sign({reference:point}),json(receipt({handoff})));
  assert.equal(a.r.status,200);assert.deepEqual(a.body,{revision:8,replay:false,eventDigest:digest,handoff});
 }
 const replay=await answerTo(sign({reference:point}),json(receipt({replay:true,handoff:{outcome:"QUEUED",pointId:point}})));
 assert.deepEqual(replay.body,{revision:8,replay:true,eventDigest:digest,handoff:{outcome:"QUEUED",pointId:point}});
});

test("signed without a readable handoff answers as signed, never as sent and never as a failure",async()=>{
 const absent=await answerTo(sign({reference:point}),json(receipt()));
 assert.equal(absent.r.status,200);assert.deepEqual(absent.body,{revision:8,replay:false,eventDigest:digest});
 for(const handoff of [null,"QUEUED",{outcome:"SENT",pointId:point},{outcome:"QUEUED",pointId:null},{outcome:"QUEUED",pointId:"room-1"},{outcome:"HELD",pointId:point},{outcome:"HELD",pointId:point,waitingReason:"SOON"},
  {outcome:"QUEUED",pointId:point,waitingReason:"AWAITING_PAYMENT"},{outcome:"NONE",pointId:point},{outcome:"QUEUED",pointId:point,doctor:actor}]){
  const a=await answerTo(sign({reference:point}),json(receipt({handoff})));
  assert.equal(a.r.status,200,JSON.stringify(handoff));
  assert.ok(!("handoff" in a.body),"an unreadable handoff is left out: "+JSON.stringify(handoff));
  assert.equal(a.body.revision,8);
 }
});

test("the handoff belongs to signing only, and the receipt stays strict",async()=>{
 const other=await answerTo({screen:"M03-S03",commandId:cmdId,expectedRevision:3,action:"ASSESSMENT_BEGIN"},json(receipt({revision:4,handoff:{outcome:"QUEUED",pointId:point}})));
 assert.equal(other.r.status,200);assert.ok(!("handoff" in other.body));
 for(const bad of [receipt({acuity:"x"}),receipt({revision:0,handoff:{outcome:"QUEUED",pointId:point}}),receipt({eventDigest:"zz"})])
  assert.equal((await answerTo(sign({reference:point}),json(bad))).r.status,503,JSON.stringify(bad).slice(0,60));
});

test("refusals of sign and send keep their status and code",async()=>{
 for(const [up,want,code] of [[422,422,"invalid_request"],[412,412,"stale_revision"],[409,409,"state_conflict"],[404,404,"triage_command_unavailable"],[403,404,"triage_command_unavailable"],[401,401,"triage_command_unavailable"],[500,503,"triage_command_unavailable"]]){
  const a=await answerTo(sign({reference:point}),json({status:up,code:"x"},up));
  assert.equal(a.r.status,want,String(up));assert.equal(a.body.code,code,String(up));
 }
});

test("the triage queue read says whether this session may send a patient to a consultation point",async()=>{
 const row={patientId:patient,caseId:kase,stage:"ASSESSING",revision:2,station:null,assignee:null,arrivedAt:"2026-12-12T08:00:00Z",paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:"NO_EMERGENCY_SIGNS",paymentState:"PAID",paymentCheckedAt:null};
 const staff=caps=>async()=>({actorId:actor,tenantId:tenant,facilityId:facility,bearer:"b".repeat(32),sessionExpiresAt:Date.now()+60000,capabilities:caps});
 const fetcher=async url=>new URL(url).pathname==="/api/v1/facility/context"?json({facilityId:facility,revision:1}):json({items:[row],truncated:false});
 const read=async caps=>(await readFacilityTriageQueue(new Request(WEB+"/api/clinical/triage/facility-queue?view=FACILITY_QUEUE"),{env,fetcher,sessionResolver:staff(caps)})).json();
 assert.equal((await read(["patient:view","triage:read","triage:sign","triage:queue"])).canSendToConsultation,true);
 assert.equal((await read(["patient:view","triage:read","triage:sign","triage:handover"])).canSendToConsultation,true);
 const signer=await read(["patient:view","triage:read","triage:assess","triage:sign"]);
 assert.equal(signer.canSendToConsultation,false);
 assert.equal(signer.items[0].caseId,kase,"the list itself is unchanged");
});
