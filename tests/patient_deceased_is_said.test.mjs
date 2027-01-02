/**
 * A patient who is marked as deceased cannot be given a new arrival, a triage case or a place in a doctor's queue. clinical-core answers 409
 * patient_deceased; these tests keep that answer as words on the screen, never as "not confirmed, try again". The doctor's intake form also
 * keeps one press as one patient. Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {writeEmergencyIntake} from "../apps/web/lib/triage-emergency-intake.mjs";
import {writeArrival} from "../apps/web/lib/triage-arrival.mjs";
import {consultation} from "../apps/web/lib/consultation-bff.mjs";
import {arrivals} from "../apps/web/lib/consultation/arrivals-bff.mjs";
import {sendRefusal} from "../apps/web/lib/triage-handoff.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const id=n=>`${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const ORIGIN="https://staff.examplehospital.cm",facility=id(3),patient=id(4),kase=id(5),point=id(6),command=id(7);
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:ORIGIN};
const stamp=Date.now();
const cookie=sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:id(1),tenantId:id(2),facilityId:facility,bearer:"VerifiedOpaqueToken1234567890",issuedAt:stamp-2000,expiresAt:stamp+600000,
 capabilities:["facility:view","triage:emergency-intake","triage:intake","triage:queue","patient:register"]},{env,now:stamp});
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const request=(path,body)=>new Request(ORIGIN+path,{method:"POST",body:JSON.stringify(body),
 headers:{origin:ORIGIN,"Content-Type":"application/json",cookie:STAFF_COOKIE+"="+cookie+"; __Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)}});
const refusing=code=>({env,fetcher:async url=>url.endsWith("/api/v1/facility/context")?json({facilityId:facility,revision:2}):json({code},409)});

const known={commandId:command,caseId:kase,patientId:patient,arrivalMode:"WALK_IN"};
const routes=[
 ["emergency arrival of a known patient",o=>writeEmergencyIntake(request("/api/clinical/triage/emergency-intake",known),o)],
 ["routine arrival",o=>writeArrival(request("/api/clinical/triage/intake",{patientId:patient,caseId:kase,commandId:command}),o)],
 ["ticket at the desk",o=>arrivals(request("/api/clinical/triage/arrivals",{commandId:command,pointId:point,patientId:patient,language:"fr"}),[],o)],
 ["place in the doctor's queue",o=>consultation(request("/api/clinical/triage/consultation/queue",{patientId:patient,pointId:point,source:"TRIAGE"}),["queue"],o)]
];
for(const [name,send] of routes)test(name+": the answer that the patient is marked as deceased reaches the screen",async()=>{
 const r=await send(refusing("patient_deceased"));
 assert.equal(r.status,409);assert.equal((await r.json()).code,"patient_deceased");
});
test("an unknown code is still not passed on",async()=>{
 for(const [name,send] of routes)assert.notEqual((await (await send(refusing("a_code_nobody_knows"))).json()).code,"a_code_nobody_knows",name);
});

test("every screen that sends one of these has the sentence, in both languages",()=>{
 assert.equal(sendRefusal(409,"patient_deceased"),"deceased");
 assert.match(read("apps/web/lib/clinical/server-message.ts"),/ patient_deceased:p\("[^"]+","[^"]+"\)/);
 for(const f of ["triage/EmergencyIntakeWorkbench","triage/RecordArrival","triage/ConsultationAssignStep","triage/QueueSteps","consultation/ArrivalDesk","dashboards/office/ReceptionPages","dashboards/doctor/drawn/DoctorTriageForms","nursing/NurseTriageAgain"])
  assert.match(read("apps/web/components/"+f+".tsx"),/serverMessage\("patient_deceased"|isKnownServerCode\(r\.error\)\?serverMessage\(r\.error/,f);
});
test("a known patient who arrives in an emergency is not labelled as having a provisional identity",()=>{
 assert.match(read("apps/web/components/triage/EmergencyIntakeWorkbench.tsx"),/\{!done\.onFile&&<span className=\{styles\.badge\}>\{t\.provisional\}<\/span>\}/);
});
test("the doctor's intake form is emptied once the arrival is recorded, so a second press registers nobody twice",()=>{
 const s=read("apps/web/components/dashboards/doctor/drawn/DoctorTriageForms.tsx");
 const form=s.slice(s.indexOf("export function EmergencyIntakeDrawn"),s.indexOf("/* ---------- Triage assessment"));
 const recorded=form.indexOf("setDone(replay?t.alreadyRegistered:t.registered)");
 assert.ok(recorded>0);
 assert.match(form.slice(recorded),/intent\.current=null;setRef\(""\);/);
 // Words that could not be saved are not thrown away with it.
 assert.match(form.slice(recorded),/if\(result\.kind==="done"\)\{setComplaint\(""\);setDanger\(""\);\}/);
});
