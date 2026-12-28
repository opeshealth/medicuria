// After a lost answer the second press is the first command: also when the form stamps the time of each press, and in every service (tests/save_answer_lost.test.mjs
// holds the first half). Payments, doses, blood, results and prescriptions come first.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(name.startsWith("."))return next(name+".ts",context);throw e;}}});
const web=new URL("../apps/web/",import.meta.url),read=p=>readFileSync(new URL(p,web),"utf8");
const {sameCommand,sendSave,serviceOf}=await import("../apps/web/lib/answer-lost.ts");
const {serverMessage,refusedMessage}=await import("../apps/web/lib/clinical/server-message.ts");
let answers=[],sent=[];
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
globalThis.document={cookie:"__Host-synq_ops_csrf=one"};
globalThis.fetch=async(url,init)=>{
 sent.push({url,key:init.headers["Idempotency-Key"],match:init.headers["If-Match"],body:init.body===undefined?null:JSON.parse(init.body)});
 const a=answers.shift();if(a==="cut")throw new TypeError("Failed to fetch");return Response.json(a.body,{status:a.status});
};
const late=name=>({status:503,body:{error:name+"_unavailable",code:name+"_unavailable"}}),ok={status:201,body:{id:"x"}};
const start=(...list)=>{answers=list;sent=[];};
const id=()=>crypto.randomUUID(),wait=()=>new Promise(r=>setTimeout(r,5)),stamp=()=>{const d=new Date();if(d.getMilliseconds()===0||d.getSeconds()===0)d.setSeconds(d.getSeconds()-1,7);return d.toISOString();};

test("the time of the first press stays the time of the act; a typed time or a later act is another command",()=>{
 const T=Date.parse("2026-12-27T10:05:20.123Z"),at=n=>new Date(T+n).toISOString();
 const first=sameCommand("dose","POST","give/1",{commandId:"a",occurredAt:at(0),deep:[{at:at(0)}]},"k1",()=>T+40);first.settle("medication_answer_lost");
 const again=sameCommand("dose","POST","give/1",{commandId:"b",occurredAt:at(60_000),deep:[{at:at(60_000)}]},"k2",()=>T+60_050);
 assert.equal(again.command.key,"k1");assert.equal(again.command.body.occurredAt,at(0));assert.equal(again.command.body.commandId,"a");
 // A form that keeps its own first time finds its own command too.
 assert.equal(sameCommand("dose","POST","give/1",{commandId:"a",occurredAt:at(0),deep:[{at:at(0)}]},"k3",()=>T+300_000).command.key,"k1");
 again.settle(null);
 assert.equal(sameCommand("dose","POST","give/1",{commandId:"c",occurredAt:at(120_000),deep:[{at:at(120_000)}]},"k4",()=>T+120_010).command.key,"k4","after a real answer it is a new act");
 const typed=sameCommand("dose","POST","give/2",{occurredAt:"2026-12-27T10:05:00.000Z"},"t1",()=>T);typed.settle("medication_answer_lost");
 assert.equal(sameCommand("dose","POST","give/2",{occurredAt:"2026-12-27T10:06:00.000Z"},"t2",()=>T+45_000).command.key,"t2","a time a person typed is part of what was said");
 const old=sameCommand("dose","POST","give/3",{occurredAt:at(-3_600_000)},"o1",()=>T);old.settle("medication_answer_lost");
 assert.equal(sameCommand("dose","POST","give/3",{occurredAt:at(-1_800_000)},"o2",()=>T).command.key,"o2","a time of an earlier act is part of it");
});
test("a typed PIN is not kept in memory",()=>{
 sameCommand("dose","POST","witnessPin/1",{pin:"1234"},"p1").settle("medication_answer_lost");
 assert.equal(sameCommand("dose","POST","witnessPin/1",{pin:"1234"},"p2").command.key,"p2");
});
test("prescriptions, doses, blood, money, staff, reports and the portal repeat the first command",async()=>{
 const rx=await import("../apps/web/lib/medication/client.ts"),dose=await import("../apps/web/lib/dose-administration/client.ts"),blood=await import("../apps/web/lib/blood-bank/client.ts");
 const bill=await import("../apps/web/lib/billing-and-cashier/client.ts"),ins=await import("../apps/web/lib/insurance/client.ts"),hr=await import("../apps/web/lib/hr/client.ts"),pro=await import("../apps/web/lib/programmes/client.ts");
 const portal=await import("../apps/web/lib/patient-portal/client.ts"),mine=await import("../apps/web/lib/patient-portal/patient-client.ts"),inc=await import("../apps/web/lib/nursing/incidents.ts");
 const body=()=>({commandId:id(),what:"a",at:stamp()});
 const ways={
  medication:["medication",()=>rx.medicationCall("POST","transition/1",body())],
  dose:["medication",()=>dose.medicationCall("POST","outcome/1",{body:body(),ifMatch:sent.length+4})],
  blood:["blood_bank",()=>blood.api("POST","action/1",{body:body()})],
  billing:["billing",()=>bill.call("POST","payments",{body:body()})],
  insurance:["insurance",()=>ins.api("POST","claims",{body:body()})],
  hr:["hr",()=>hr.call("POST","things",{body:body()})],
  programmes:["programmes",()=>pro.call("POST","signals",body(),id())],
  portalStaff:["portal",()=>portal.call("POST","threads/1/reply",{body:body(),key:id()})],
  portalPatient:["portal",()=>mine.pcall("POST","threads",{body:body(),key:id()})],
  incidents:["incidents",()=>inc.incidentsCall("POST","reports",body())],
  ownFetch:["operations",()=>{const b=body();return sendSave("operations","/api/operations/proxy/connectors/M37/compose",{body:b,key:b.commandId});}]};
 for(const [name,[service,press]] of Object.entries(ways))for(const lost of [late(service),"cut"]){
  start(lost,ok,ok);
  const first=await press();assert.equal(first.error??first.code,service+"_answer_lost",name);
  assert.doesNotMatch(refusedMessage("Not saved. ",first.error??first.code,"en"),/Not saved/,name);
  await wait();assert.equal((await press()).ok,true,name);await wait();await press();
  assert.deepEqual([sent[1].key,sent[1].match,sent[1].body],[sent[0].key,sent[0].match,sent[0].body],name);
  assert.notEqual(sent[2].body.commandId,sent[0].body.commandId,name+": after a real answer the same words are a new act");
 }
});
test("specialty care and referrals say it is not known; their own ledgers keep the command",async()=>{
 const sp=await import("../apps/web/lib/specialty/client.ts"),ref=await import("../apps/web/lib/referrals/client.ts"),{refusalText}=await import("../apps/web/lib/specialty/labels.ts");
 const attempt=sp.commandAttempt("episodes",{a:1});
 for(const lost of [late("specialty"),"cut"]){start(lost);assert.equal((await sp.api("POST","episodes",{body:{a:1},attempt})).error,"specialty_answer_lost");}
 for(const lost of [late("referrals"),"cut"]){start(lost);assert.equal((await ref.api("POST","create",{body:{},command:{key:id(),scope:"a".repeat(64)}})).error,"referrals_answer_lost");}
 start(late("referrals"));assert.equal((await ref.api("GET","page")).error,"referrals_unavailable");
 assert.equal(refusalText("specialty_answer_lost","fr"),serverMessage("specialty_answer_lost","fr"));
});
test("a refusal keeps its code and what the service said beside it",async()=>{
 start({status:409,body:{error:"conflict",details:["HEAD_NOT_ACTIVE"]}});
 const r=await sendSave("hr","/api/hr/proxy/departments/1/head",{body:{},key:id()});
 assert.deepEqual([r.ok,r.status,r.code,r.said.details[0]],[false,409,"conflict","HEAD_NOT_ACTIVE"]);
 assert.deepEqual(["/api/billing-and-cashier/proxy/x","/api/patient-portal/proxy/x","/api/hr/proxy/x","/api/clinical/triage/x"].map(serviceOf),["billing","portal","hr","clinical"]);
});
test("the pages with a call of their own use the same mechanism",()=>{
 const D="components/dashboards/";
 for(const f of [D+"doctor/drawn/DoctorMessages.tsx",D+"doctor/drawn/DoctorTasks.tsx",D+"doctor/drawn/ResultReviewDrawer.tsx",D+"doctor/ReturnedWork.tsx",D+"doctor/desk.ts",D+"office/reception-kit.tsx",
  D+"triage/emergency/ed-events.ts",D+"triage/emergency/ed-resus.ts",D+"triage/emergency/ed-handover.ts",D+"triage/emergency/ed-m29.ts","components/nursing/NurseMedicationRound.tsx","components/nursing/NurseTaskPanel.tsx","components/analytics/director/shared.tsx"])
  assert.match(read(f),/await sendSave(?:<[^(]*>)?\(/,f);
 for(const f of ["components/imaging-drawn/ImagingDrawnForms.tsx","components/imaging-drawn/ImagingDrawnPages.tsx","components/specialty/SpecialtyWorkbench.tsx","components/specialty/SpecialtyPackageScreen.tsx","components/pharmacy/PharmacyWorkbench.tsx"])
  assert.doesNotMatch(read(f),/t\.(?:refused|denied)\+refusalText\((?:r\.)?error/,f);
});
test("settings, colours, evidence rules and the director's profile: Not saved is said only when it is true",async()=>{
 const {mayBeSaved}=await import("../apps/web/lib/answer-lost.ts");
 for(const [status,code] of [[0,"settings_unavailable"],[502,"settings_unavailable"],[503,"operations_unavailable"],[409,"operations_answer_lost"]])assert.equal(mayBeSaved({status,code}),true,code);
 for(const [status,code] of [[0,"offline"],[400,"invalid_setting_value"],[409,"stale_version"],[503,"evidence_issuer_not_configured"],[503,"module_not_authorized"],
  [503,"cell_not_integrated"],[503,"evidence_settings_not_approved"],[503,"database_role_denied"],[503,"db_role_denied"],[503,"service_token_unavailable"]])assert.equal(mayBeSaved({status,code}),false,code);
 for(const f of ["components/settings/ModuleSettingsPanel.tsx","components/evidence/EvidenceSettings.tsx","components/evidence/EvidencePanel.tsx","components/facility-configuration/control-panel/DirectorExtras.tsx"])
  assert.match(read(f),/mayBeSaved\(.*\)\?answerLostText\(/,f);
 assert.match(read("components/evidence/EvidencePanel.tsx"),/code==="evidence_unavailable"&&mayBeSaved\(\{status,code\}\)\?answerLostText\(lang\):t\.errors/,"no answer is not \"not available\"");
 assert.match(read("components/settings/ModuleSettingsPanel.tsx"),/setNotice\(refusedWords\(r,lang\)\)/);
});
