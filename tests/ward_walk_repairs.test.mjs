/** Eight findings of the ward test of 26 December 2026, one or more checks for each. The pure parts are run; the screens and the Java are read. */
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const web="apps/web/",clinical="services/clinical-core/src/main/java/org/medicuria/";

test("1: the complaint typed at triage is what every list shows, never how the patient arrived",async()=>{
 const {complaintOf}=await import("../apps/web/lib/consultation/triage-rows.mjs");
 assert.equal(complaintOf({arrivalReason:null,narrative:"Arrived: Walking\nMain complaint: Fever\nSince: 2 days"}),"Fever");
 assert.equal(complaintOf({arrivalReason:null,narrative:"Arrivée : À pied\nMotif principal : Fièvre"}),"Fièvre");
 assert.equal(complaintOf({arrivalReason:"Cough",narrative:"Main complaint: Cough and fever"}),"Cough and fever","the nurse's words are the newer ones");
 assert.equal(complaintOf({arrivalReason:" Cough ",narrative:null}),"Cough");
 assert.equal(complaintOf({arrivalReason:null,narrative:"Patient seen, looks well"}),"Patient seen, looks well","a note without labels gives its first line");
 assert.equal(complaintOf({arrivalReason:null,narrative:"Arrived: Walking\nSince: 2 days"}),null);
 assert.equal(complaintOf(null),null);
 for(const f of ["nursing/NurseTriage.tsx","nursing/NurseMyWorkParts.tsx","nursing/NurseTriageAgain.tsx","dashboards/triage/emergency/ed-board-rows.ts","dashboards/triage/emergency/EdCase.tsx"])
  assert.match(read(web+"components/"+f),/complaintOf\(/,f);
 assert.doesNotMatch(read(web+"components/nursing/NurseTriage.tsx"),/narrative\?\.split/);
 const list=read(clinical+"triage/TriageReadService.java"),queue=read(clinical+"triage/ConsultationJdbc.java");
 assert.match(list,/static String complaint\(/);assert.match(list,/Motif principal/);
 assert.match(queue,/TriageReadService\.complaint\(/);
});

test("2: how the patient arrived is never assumed",async()=>{
 const {arrivalAnswer}=await import("../apps/web/lib/triage/arrival.mjs");
 assert.equal(arrivalAnswer("AMBULANCE"),"3");
 for(const c of ["WALK_IN","REFERRAL","OTHER","",null,undefined])assert.equal(arrivalAnswer(c),"",String(c));
 for(const f of ["NurseTriage","NurseTriageAgain"]){
  const s=read(web+"components/nursing/"+f+".tsx");
  assert.doesNotMatch(s,/arr:"0"/,f);assert.match(s,/if\(!form\.arr&&askedArrival\.current!==/,f+": asked once, never a stop");
 }
 const s=read(web+"components/nursing/NurseTriage.tsx");
 assert.match(s,/eArrived:"Choose how the patient arrived, or sign again/);assert.match(s,/eArrived:"Choisissez comment le patient est arrivé, ou signez/);
 assert.match(read(web+"components/dashboards/triage/emergency/ed-events.ts"),/WALK_IN:\["Walk-in","Sans rendez-vous"\]/);
 assert.doesNotMatch(read(web+"components/dashboards/triage/emergency/EdCase.tsx"),/"Mode d’arrivée"\),"—"\]/);
});

test("3: after a lost reply the page looks before it speaks",async()=>{
 const {lostReply,openHandoverLike,sendSurely}=await import("../apps/web/lib/nursing/lost-reply.mjs");
 const lost={ok:false,error:"nursing_unavailable",status:503},kept={ok:true,data:{handoverId:"H1"},status:201};
 assert.equal(lostReply(lost),true);assert.equal(lostReply({ok:false,error:"invalid_response",status:503}),true);
 for(const r of [kept,{ok:false,error:"offline",status:0},{ok:false,error:"module_not_authorized",status:503},{ok:false,error:"handover_open_exists",status:409}])assert.equal(lostReply(r),false,JSON.stringify(r));
 const now=async()=>{};
 // Found saved: the second send is not needed.
 let puts=0;let r=await sendSurely(async()=>{puts++;return lost;},{look:async()=>({handoverId:"H1"}),pause:now});
 assert.equal(r.ok,true);assert.equal(r.data.handoverId,"H1");assert.equal(puts,1);
 // Not found: the same command is repeated, which the service answers as a replay.
 puts=0;r=await sendSurely(async()=>++puts===1?lost:kept,{look:async()=>null,pause:now});
 assert.equal(r.ok,true);assert.equal(puts,2);
 // Still no answer: said as unknown, never as "not sent".
 r=await sendSurely(async()=>lost,{pause:now});assert.deepEqual([r.ok,r.error],[false,"answer_lost"]);
 // A refusal is an answer and is given at once.
 puts=0;r=await sendSurely(async()=>{puts++;return {ok:false,error:"not_allowed",status:403};},{pause:now});assert.equal(r.error,"not_allowed");assert.equal(puts,1);
 const body={receiverId:"AB",situation:"S ",background:"B",assessment:"A",recommendation:"R"},row={handoverId:"h",status:"SUBMITTED",receiverId:"ab",situation:"S",background:"B",assessment:"A",recommendation:"R"};
 assert.equal(openHandoverLike([row],body)?.handoverId,"h");
 assert.equal(openHandoverLike([{...row,status:"WITHDRAWN"}],body),null);assert.equal(openHandoverLike([{...row,situation:"X"}],body),null);assert.equal(openHandoverLike(null,body),null);
 for(const f of ["NurseWriteHandover","NurseNewTask"]){const s=read(web+"components/nursing/"+f+".tsx");assert.match(s,/sendSurely\(/,f);assert.match(s,/answer_lost/,f);assert.match(s,/deux fois/,f);}
});

test("4: a home whose rights were not read says so and tries again",async()=>{
 const {homeUnread}=await import("../apps/web/lib/app-shell/role-profile.mjs");
 const {default:nav}=await import("../apps/web/lib/app-shell/role-nav.mjs");
 const [profile]=Object.entries(nav.homes).find(([,a])=>a==="M01")??["R02"];
 assert.equal(homeUnread(profile,{M01:"unreachable",M02:"unreachable"}),true);
 assert.equal(homeUnread(profile,{M01:"available"}),false);
 assert.equal(homeUnread(profile,{M01:"role"}),false,"a refusal is an answer");
 assert.equal(homeUnread(null,{M01:"unreachable",M02:"off"}),true);
 assert.equal(homeUnread(null,{M01:"available",M02:"unreachable"}),false);
 assert.equal(homeUnread(null,{M01:"role",M02:"off"}),false);
 const s=read(web+"components/app-shell/ModuleHome.tsx");
 assert.match(s,/still reading your rights/);assert.match(s,/lit encore vos droits/);assert.match(s,/data-rights-unread/);
});

test("5: the history of a bag and of a request is shown, and a failed read is said",async()=>{
 const {unitLog,requestLog,UNIT_STEP}=await import("../apps/web/lib/blood-bank/unit-history.mjs");
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodWorkflow.java");
 for(const [,a] of java.matchAll(/^ {2}([A-Z_]+)\("m15:/gm))assert.ok(UNIT_STEP[a],"no words for "+a);
 const log=unitLog([{version:1,action:"RECEIVE",fromState:null,toState:"RECEIVED",actorId:"p1",occurredAt:"2026-12-26T08:00:00Z"}],id=>id==="p1"?"Ngo":"—");
 assert.deepEqual(log,[{at:"2026-12-26T08:00:00Z",by:"Ngo",what:{en:"Received",fr:"Reçue"}}]);
 const q=requestLog({status:"REFUSED",createdAt:"2026-12-26T08:00:00Z",requestedBy:"p1",decidedAt:"2026-12-26T09:00:00Z",decidedBy:"p2",refusalReason:"None left"},id=>id);
 assert.deepEqual(q.map(x=>[x.what.en,x.by,x.note]),[["Requested","p1",undefined],["Cannot supply","p2","None left"]]);
 assert.equal(requestLog({status:"REQUESTED",createdAt:"2026-12-26T08:00:00Z",requestedBy:"p1"},id=>id).length,1);
 const c=read(web+"components/drawn-support/register/connect-blood.ts"),app=read(web+"components/drawn-support/register/RegisterApp.tsx");
 assert.match(c,/"trace\/"\+/);assert.equal(c.match(/detail:unitHistory/g)?.length,2);assert.equal(c.match(/detail:unitFile/g)?.length,3);
 assert.match(app,/historyUnread/);
});

test("6: a task for the whole ward says so and leads to the tasks",()=>{
 const s=read(web+"components/nursing/NursingWorkbench.tsx");
 assert.match(s,/wholeWard:"Whole ward"/);assert.match(s,/wholeWard:"Tout le service"/);assert.match(s,/data-whole-ward-task/);
});

test("7: reserved beds are not free, and a patient who pays later reads so",async()=>{
 for(const f of ["facility/BedOccupancyJdbc.java","facility/AdtWorkflowJdbc.java"]){const s=read(clinical+f);assert.match(s,/BEDS_HELD/,f);assert.match(s,/m\.put\("reserved"/,f);}
 for(const f of ["bed-occupancy","adt-workflow"])assert.match(read("contracts/openapi/medicuria-m04-"+f+"-v1.json"),/reserved/i,f);
 const q=read(web+"components/triage/ConsultationQueue.tsx");
 assert.match(q,/paysLater:"Pays later"/);assert.match(q,/paysLater:"Paie plus tard"/);assert.match(q,/EMERGENCY_PAYMENT_DEFERRED/);
 const d=read(web+"components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
 assert.equal(d.match(/key=\{dayKey\} suppressHydrationWarning/g)?.length,2,"the date is written again in the browser, on the hospital's day");
});

test("8: the vital signs of a long list are read a few at a time",async()=>{
 const {fewAtOnce}=await import("../apps/web/lib/clinical/few-at-once.mjs");
 const take=fewAtOnce(3);let now=0,most=0;
 const out=await Promise.all(Array.from({length:20},(_,i)=>take(async()=>{now++;most=Math.max(most,now);await new Promise(r=>setTimeout(r,1));now--;if(i===5)throw Error("x");return i;}).catch(()=>-1)));
 assert.equal(most,3);assert.equal(out[19],19);assert.equal(out[5],-1,"a failed read gives its place back");
 assert.match(read(web+"components/dashboards/doctor/drawn/DoctorInpatients.tsx"),/fewAtOnce\(/);
});

test("9: second walk: names, the pay-later mark, the phone list and the reason of admission",async()=>{
 assert.match(read(web+"components/nursing/NursingWorkbench.tsx"),/usePatientIdentities\(.*sentByMe\.rows/,"the names of the handovers sent are asked too");
 const java=read(clinical+"triage/ConsultationEligibility.java");
 assert.equal(java.match(/return withDeferral\(a,e,c,decide\(/g)?.length,2,"both ways an emergency is decided");
 assert.match(java,/arrival\.deferred\(\)\?new Decision\(d\.waiting\(\),d\.emergency\(\),DEFERRED\.state\(\)\):d;\s*\}catch\(RuntimeException unreadable\)\{return d;\}/,"a label only: it never holds the patient");
 const phone=read(web+"components/nursing/nurse-dw3.module.css").split("@media(max-width:767px){").find(p=>p.includes("(.cx-pages)>span"))??"";
 assert.match(phone,/td :is\(button,a\):not\(:global\(\.cx-q\)\),\.root\.root :global\(\.cx-pages\) button\{min-height:var\(--control-height-bedside\)\}/);
 assert.match(phone,/td b\{min-width:0;white-space:normal;overflow-wrap:anywhere\}/);
 assert.match(read(web+"components/dashboards/nurse/NurseDashboard.tsx"),/useStayReasons\(page==="ward"/);
 assert.doesNotMatch(read(web+"components/drawn-support/register/connect-blood.ts"),/by:nameOf\(/);
});
