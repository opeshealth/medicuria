// Triage in one press, 24 December 2026. The form of the patient opens at once, and signing carries them from "Arrived" to the doctor's queue: the
// nurse never has to know that the service wants a first look, a place in the queue, a call and a start before it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load,mount,settle,press,change,serve,h,dom} from "./one_press_harness.mjs";
import {emergencyCodes,nextForTriage,priorityWords,routineCodes} from "../apps/web/lib/triage/next-patient.mjs";
const P="5f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",C="3f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",POINT="7f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",STATION="8f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
/** The service has its own clock; its answers carry it, as every web server's do. This computer's clock plays no part. */
const SERVICE_NOW="2026-12-24T07:05:00Z",plainFetch=globalThis.fetch;
globalThis.fetch=async(...a)=>{const r=await plainFetch(...a);r.headers.set("date",new Date(SERVICE_NOW).toUTCString());return r;};
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
/** The triage service, with its own order of steps: anything out of order is refused as clinical-core refuses it. */
function triageService({emergency=false,firstLook=null,late=0,cleared=true,arrived="2026-12-24T07:00:00Z"}={}){
 const s={cleared,stage:"ARRIVED",revision:1,firstLook,emergency,done:[],refused:[],seen:new Map(),doctor:null,reads:0};
 const need=(ok,code)=>{if(!ok)throw Error(code);},micros=t=>Date.parse(t)*1000+Number(/\.\d{3}(\d{3})Z$/.exec(t)?.[1]??0);
 const act={PAYMENT_CHECK:()=>{need(["ARRIVED","WAITING"].includes(s.stage),"stage");if(s.paysNext)s.cleared=true;},FIRST_LOOK:b=>{need(["ARRIVED","WAITING","CALLED"].includes(s.stage),"stage");s.firstLook=b.text;if(b.text==="EMERGENCY")s.emergency=true;},
  QUEUE_ENQUEUE:b=>{need(s.stage==="ARRIVED"&&b.reference===STATION,"stage");s.stage="WAITING";},
  QUEUE_CALL:()=>{need(s.stage==="WAITING","stage");need(s.emergency||s.firstLook,"first_look_required");need(s.emergency||s.cleared,"payment_not_cleared");s.stage="CALLED";},
  ASSESSMENT_BEGIN:()=>{need(s.stage==="CALLED","stage");s.stage="ASSESSING";},
  ASSESSMENT_NARRATIVE:b=>{need(s.stage==="ASSESSING","stage");s.note=b.text;},OBSERVATION_SET:b=>{need(s.stage==="ASSESSING","stage");for(const o of b.observations){const at=micros(o.takenAt);need(at>=micros(arrived)&&at<=micros(SERVICE_NOW)+6e7,"observation_time");}s.vitals=b.observations;},
  MEASUREMENT_DECLINED:()=>need(s.stage==="ASSESSING","stage"),ESCALATION_RAISED:()=>{need(!s.escalated,"escalation already active");s.escalated=true;},
  ASSESSMENT_ATTEST:b=>{need(s.stage==="ASSESSING","stage");s.stage="ASSESSED";s.doctor=b.reference;},CLINICIAN_PRIORITY_SET:b=>{need(s.stage==="ASSESSED","stage");s.stage="PRIORITIZED";s.priority=b.text;}};
 s.answer=(url,init)=>{
  if(url.includes("/facility-queue")&&!url.includes("view=FACILITY_QUEUE"))return {body:{items:[]}};
  if(url.includes("/facility-queue"))return {body:{canSendToConsultation:true,items:s.reads++<late||!["ARRIVED","WAITING","CALLED","ASSESSING"].includes(s.stage)?[]:[{patientId:P,caseId:C,stage:s.stage,revision:s.revision,station:null,arrivedAt:arrived,manualEscalation:s.escalated===true,paused:false,safetyHold:false,emergency:s.emergency,firstLook:s.firstLook,paymentCleared:s.cleared,visitReason:null}]}};
  if(url.includes("/triage/commands/")){const b=JSON.parse(init.body);
   if(s.seen.has(b.commandId))return {body:s.seen.get(b.commandId)};
   if(b.expectedRevision!==s.revision)return {status:412,body:{error:"stale_revision"}};
   try{act[b.action](b);}catch(e){s.refused.push(b.action+":"+e.message);return {status:409,body:{error:e.message}};}
   s.revision++;s.done.push(b.action);const receipt={caseId:C,revision:s.revision,replay:false,...(b.action==="ASSESSMENT_ATTEST"?{handoff:{outcome:"QUEUED",pointId:POINT}}:{})};s.seen.set(b.commandId,receipt);return {body:receipt};}
  if(url.includes("/triage/arrivals"))return {body:{arrivals:[{...(s.owes?{paymentState:"AWAITING_PAYMENT"}:{}),arrivalId:C,pointId:POINT,queueNumber:4,channel:"GATE",identified:true,patientId:P,state:"REGISTERED",admission:"AWAITING_TRIAGE",queueState:null,recordedAt:"2026-12-24T07:00:00Z",answers:[{value:"Fever since Tuesday"}],awaitingTriage:s.stage==="NONE"}]}};
  if(url==="/api/clinical/triage/intake"){s.opened=(s.opened??0)+1;s.stage="ARRIVED";s.arrivalBody=JSON.parse(init.body);return {body:{caseId:C,patientId:P,stage:"ARRIVED",revision:1}};}
  if(url.includes("/stations"))return {body:{stations:[{id:STATION,nameEn:"Triage 1",nameFr:"Triage 1",active:true}]}};
  if(url.includes("/consultation/points"))return {body:{points:[{pointId:POINT,nameEn:"General consultation",nameFr:"Consultation",active:true}]}};
  if(url.includes("/registry/proxy/read/"))return {body:{patientId:P,legalName:"SYNTHETIC PERSON",dateOfBirth:"1980-02-01",administrativeSex:"male",identityStatus:"VERIFIED",revision:1}};
  if(url.includes("/registry/proxy/names"))return {body:{items:[{patientId:P,legalName:"SYNTHETIC PERSON",dateOfBirth:"1980-02-01",administrativeSex:"male"}]}};
  return null;};
 return s;
}
const open=async (s,{list=false}={})=>{serve(s.answer);dom.window.history.replaceState(null,"","/workforce/triage/triage-assessment"+(list?"":"?patient="+P+"&case="+C));
 const {NurseTriage}=load("apps/web/components/nursing/NurseTriage.tsx");const p=await mount(h(NurseTriage));await settle();return p;};
/** What only the nurse can say: how the patient arrived, danger signs, allergy answer, readings and priority. */
const fill=async(p,{danger="none",priority="ROUTINE"}={})=>{
 for(const [k,v] of Object.entries({arr:"1",ds:danger,al:"none",t:"37",sys:"120",dia:"80",hr:"76",rr:"16",o2:"98",oxygen:"ROOM_AIR",ac:priority}))await change(p.host.querySelector("#nt-"+k),v);};

test("from Arrived to signed and in the doctor's queue: one form, one press",async()=>{
 const s=triageService(),p=await open(s);
 assert.ok(p.host.querySelector("[data-nurse-triage-card]"),"the form of this patient is open, not a list: "+p.host.textContent.slice(0,200));
 assert.equal(p.host.querySelector("#nt-cc").value,"Fever since Tuesday","what reception wrote is already in the complaint");
 assert.equal(p.host.querySelector("#nt-ds").value,"","a danger sign is never answered for the nurse");
 assert.equal(p.host.querySelector("#nt-arr").value,"","how the patient arrived is asked, never assumed");
 await fill(p);await press(p.host.querySelector('[data-nurse-triage-card] button[type="submit"]'));await settle();
 assert.deepEqual(s.refused,[]);assert.deepEqual(s.done.slice(0,5),["FIRST_LOOK","QUEUE_ENQUEUE","QUEUE_CALL","ASSESSMENT_BEGIN","ASSESSMENT_NARRATIVE"]);
 assert.equal(s.doctor,POINT,p.host.textContent);assert.equal(s.stage,"PRIORITIZED");assert.match(s.note,/Fever since Tuesday/);assert.match(s.note,/^Arrived: Wheelchair/);
 assert.equal(s.done.filter(a=>a.startsWith("OBSERVATION")).length,1,"all vital signs go in one command");assert.equal(s.vitals.length,6);
 assert.match(p.host.textContent,/Patient is in the doctor's queue/);
});
test("a temperature of 55 or a saturation of 150 is refused on the form, without a confirm button",async()=>{
 globalThis.requestAnimationFrame??=f=>setTimeout(f,0);
 const s=triageService(),p=await open(s);await fill(p);
 for(const [id,bad,good] of [["t","55","37"],["o2","150","98"]]){
  await change(p.host.querySelector("#nt-"+id),bad);
  assert.match(p.host.querySelector(`[data-impossible="${id}"]`).textContent,/cannot be above/);assert.equal(p.host.querySelector(`[data-confirm-value="${id}"]`),null);
  await press(p.host.querySelector('[data-nurse-triage-card] button[type="submit"]'));await settle();assert.notEqual(s.doctor,POINT,id+": nothing is signed");assert.equal(s.vitals,undefined);
  await change(p.host.querySelector("#nt-"+id),good);assert.equal(p.host.querySelector(`[data-impossible="${id}"]`),null);
 }
 await p.close();
});
test("how the patient arrived is asked once; the second press signs without it",async()=>{
 // The stand-in browser of this test has no animation frames; the page uses one to move to the question.
 globalThis.requestAnimationFrame??=f=>setTimeout(f,0);
 const s=triageService(),p=await open(s),sign=()=>p.host.querySelector('[data-nurse-triage-card] button[type="submit"]');
 await fill(p);await change(p.host.querySelector("#nt-arr"),"");
 await press(sign());await settle();assert.notEqual(s.doctor,POINT,"the first press asks");
 await press(sign());await settle();assert.equal(s.doctor,POINT,p.host.textContent);
 assert.doesNotMatch(s.note,/Arrived/,"the note does not say what nobody chose");await p.close();
});
test("a workstation whose clock is days behind or ahead still signs: the readings carry the service's time",async()=>{
 const real=Date.now;
 for(const days of [-3,3]){
  Date.now=()=>Date.parse(SERVICE_NOW)+days*864e5+(real()%60000);
  try{const s=triageService(),p=await open(s);await fill(p);await press(p.host.querySelector('[data-nurse-triage-card] button[type="submit"]'));await settle();
   assert.deepEqual(s.refused,[],String(days));assert.equal(s.doctor,POINT,p.host.textContent);await p.close();}finally{Date.now=real;}
 }
});
test("an emergency is called and started by opening its form; every earlier state opens the same form",async()=>{
 const s=triageService({emergency:true}),p=await open(s);
 assert.deepEqual(s.done,["QUEUE_ENQUEUE","QUEUE_CALL","ASSESSMENT_BEGIN"]);assert.ok(p.host.querySelector("[data-nurse-triage-card]"));await p.close();
 for(const stage of ["WAITING","CALLED"]){const x=triageService({firstLook:"NO_EMERGENCY_SIGNS"});x.stage=stage;const q=await open(x);assert.equal(x.stage,"ASSESSING",stage);assert.ok(q.host.querySelector("[data-nurse-triage-card]"));await q.close();}
});
test("a list read a moment too early does not lose the patient",async()=>{
 const s=triageService({late:2}),p=await open(s);
 for(let i=0;i<120&&!p.host.querySelector("[data-nurse-triage-card]");i++)await settle();
 assert.ok(p.host.querySelector("[data-nurse-triage-card]"));
});
test("straight from reception, with no triage visit yet: the visit is opened on the way, once, and the form with the reason",async()=>{
 const s=triageService();s.stage="NONE";const p=await open(s);for(let i=0;i<60&&!p.host.querySelector("[data-nurse-triage-card]");i++)await settle();
 assert.equal(s.opened,1);assert.ok(p.host.querySelector("[data-nurse-triage-card]"),p.host.textContent.slice(0,300));assert.equal(p.host.querySelector("#nt-cc").value,"Fever since Tuesday");
});
test("charged at reception and not paid yet: the row says so, one press sends to the cashier and opens no visit; once paid the same press opens the form",async()=>{
 const s=triageService();s.stage="NONE";s.owes=true;const p=await open(s,{list:true});for(let i=0;i<10&&!p.host.querySelector("[data-triage-to-cashier]");i++)await settle();
 assert.match(p.host.querySelector("tr[data-case-id]").textContent,/Waiting for payment/);
 await press(p.host.querySelector("[data-triage-to-cashier]"));for(let i=0;i<4;i++)await settle();
 assert.match(p.host.textContent,/goes to the cashier/);assert.equal(s.opened??0,0);
 s.owes=false;await press(p.host.querySelector("[data-triage-to-cashier]"));for(let i=0;i<60&&!p.host.querySelector("#nt-cc");i++)await settle();
 assert.equal(s.opened,1);assert.ok(p.host.querySelector("#nt-cc"));
});
test("an unpaid routine patient: said before anything is typed; a danger sign opens the form at once",async()=>{
 const s=triageService({cleared:false}),p=await open(s);
 assert.match(p.host.textContent,/Waiting for payment/);assert.match(p.host.textContent,/once the consultation fee is paid/);
 assert.equal(p.host.querySelector("#nt-cc"),null,"nothing to type that would be refused at the end");assert.deepEqual(s.done,[]);
 await change(p.host.querySelector("#nt-ds"),"breathing");assert.equal(p.host.querySelector("#nt-cc").value,"Fever since Tuesday");
 await fill(p,{danger:"breathing",priority:"EMERGENCY"});await press(p.host.querySelector('[data-nurse-triage-card] button[type="submit"]'));await settle();
 assert.equal(s.doctor,POINT,"an emergency never waits for the cashier");
});
test("an unpaid emergency signed within the second of the arrival is saved: escalated once, the readings never dated before the arrival",async()=>{
 // The clock of the service is read in whole seconds and the arrival is kept to the microsecond: a quick nurse signs "before" the arrival.
 const real=Date.now;Date.now=()=>Date.parse(SERVICE_NOW);
 try{
  const s=triageService({cleared:false,arrived:"2026-12-24T07:05:00.412345Z"}),p=await open(s);
  await change(p.host.querySelector("#nt-ds"),"bleeding");await fill(p,{danger:"bleeding",priority:"EMERGENCY"});
  await press(p.host.querySelector('[data-nurse-triage-card] button[type="submit"]'));await settle();
  assert.deepEqual(s.refused,[],p.host.textContent.slice(0,300));assert.equal(s.done[0],"FIRST_LOOK");assert.equal(s.done.filter(x=>x==="ESCALATION_RAISED").length,1);
  assert.equal(s.doctor,POINT);await p.close();
 }finally{Date.now=real;}
});
test("one press sends an unpaid patient to the cashier; a fee paid meanwhile opens the form instead",async()=>{
 const s=triageService({cleared:false}),p=await open(s);await press(p.host.querySelector("[data-triage-to-cashier]"));for(let i=0;i<4;i++)await settle();
 assert.deepEqual(s.done,["PAYMENT_CHECK"]);assert.match(p.host.textContent,/goes to the cashier/);assert.equal(p.host.querySelector("[data-nurse-triage-card]"),null);
 const row=p.host.querySelector("tr[data-case-id]");assert.match(row.textContent,/Waiting for payment.*Send to the cashier.*Danger signs/);await p.close();
 const paid=triageService({cleared:false});paid.paysNext=true;const q=await open(paid);await press(q.host.querySelector("[data-triage-to-cashier]"));for(let i=0;i<4;i++)await settle();
 assert.ok(q.host.querySelector("#nt-cc"));
});
test("take next: an emergency, then the longest wait of today, then an earlier day",()=>{
 const day=t=>t.slice(0,10),r=(k,arrivedAt,x={})=>({k,arrivedAt,...x}),all=[r("yesterday","2026-12-23T08:00:00Z"),r("ten","2026-12-24T10:00:00Z"),r("nine","2026-12-24T09:00:00Z"),r("held","2026-12-24T06:00:00Z",{safetyHold:true}),r("unpaid","2026-12-24T05:00:00Z",{stage:"WAITING",paymentCleared:false}),r("urgent","2026-12-24T11:00:00Z",{emergency:true})];
 const order=[];for(let left=all;;){const n=nextForTriage(left,"2026-12-24",day);if(!n)break;order.push(n.k);left=left.filter(x=>x!==n);}
 assert.deepEqual(order,["urgent","nine","ten","yesterday"]);
});
test("a priority code is said in words",()=>{
 assert.equal(priorityWords("SYN_P2","en"),"Priority 2");assert.equal(priorityWords("SYN_P2","fr"),"Priorité 2");assert.equal(priorityWords("URGENT","fr"),"Urgent");assert.equal(priorityWords("VERY_ILL","en"),"Very ill");assert.equal(priorityWords(null,"en"),"");
});
test("every Triage button leads to the form of its patient, for every job that triages",()=>{
 const ctx=read("apps/web/components/dashboards/triage/emergency/ed-context.tsx"),page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(ctx,/BEFORE_CALL\.has\(r\.stage\)\)return qs\(SCREENS\.assess/);assert.match(ctx,/router\.push\(qs\(SCREENS\.assess,answer\.caseId/);
 assert.match(page,/screenId==="M03-S03"&&\(await searchParams\)\?\.details!=="1"\)return <TriageCard\/>/);
 assert.match(read("apps/web/components/triage/TriageAssessmentWorkspace.tsx"),/screenPath\("M03-S03"\)\}\?\$\{caseQs\(row\)\}`\} onClick=\{handoffClick\(row\.patientId\)\} data-m03-next-step/);
});

test("a danger sign can be signed with any hospital's own list of priorities, and never with a low one",()=>{
 const list=(...names)=>names.map((labelEn,i)=>({code:"P"+(i+1),labelEn}));
 // No level has the word "Emergency": the highest is the emergency. Before, no choice was accepted and the triage could not be signed.
 const own=list("Immediate","Urgent","Standard","Non-urgent");
 assert.deepEqual(emergencyCodes(own),["P1"]);assert.deepEqual(routineCodes(own),["P3","P4"]);
 // A level above "Emergency" is an emergency too.
 const five=list("Resuscitation","Emergency","Urgent","Less urgent","Non-urgent");
 assert.deepEqual(emergencyCodes(five),["P1","P2"]);assert.deepEqual(routineCodes(five),["P5"]);
 assert.deepEqual(emergencyCodes(list("Red","Yellow","Green")),["P1"]);assert.deepEqual(routineCodes(list("Red","Yellow","Green")),["P3"]);
 assert.deepEqual(emergencyCodes(list("Emergency","Urgent","Non-emergency")),["P1"]);
 for(const none of [null,[]]){assert.deepEqual(emergencyCodes(none),["EMERGENCY"]);assert.deepEqual(routineCodes(none),["ROUTINE"]);}
 for(const f of ["NurseTriage","NurseTriageAgain"]){const src=readFileSync(new URL("../apps/web/components/nursing/"+f+".tsx",import.meta.url),"utf8");
  assert.match(src,/form\.ds!=="none"&&!em(ergencyLevels\.includes\(form\.ac\))?\)return "ac:"/,f);assert.match(src,/emergencyCodes\(labels\)/,f);}
});

test("signing or escalating at once waits for the steps the opened card is still sending: no false \"someone else changed this record\"",()=>{
 const src=readFileSync(new URL("../apps/web/components/nursing/NurseTriage.tsx",import.meta.url),"utf8").replace(/\r\n/g,"\n");
 assert.match(src,/const run=preSteps\(r\);greeting\.current=run\.catch\(\(\)=>null\);await run;/);
 const sign=src.slice(src.indexOf("async function sign()"));
 assert.ok(sign.indexOf("greeted.current=row.caseId;")<sign.indexOf("await greeting.current;")&&sign.indexOf("await greeting.current;")<sign.indexOf("await preSteps(row,"));
 assert.match(src,/async function escalateNow\([^)]*\):Promise<boolean>\{\n  await greeting\.current;/);
});
