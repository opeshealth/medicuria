// Found on the emptied demo, 22 December 2026: a walk-in registered at reception waited for triage and was in no nurse's list, because the triage
// queue lists triage cases only and nobody opened one.
import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {WAITING_TEXT,cameAt,ticketOf,caseIdOf,commandIdOf,mergeByArrival,openWaitingArrival,parseWaitingArrivals,saidEmergencyIn,showsEmergency,emergencyFirst,withoutQueued} from "../apps/web/lib/triage/waiting-arrivals.mjs";
import {nextForTriage,waitsForPayment} from "../apps/web/lib/triage/next-patient.mjs";
import {parseArrival} from "../apps/web/lib/triage-arrival.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const A="3f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",B="4f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",P="5f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",Q="6f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",POINT="7f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
const arrival=(x={})=>({arrivalId:A,pointId:POINT,queueNumber:1,channel:"TRIAGE",identified:true,patientId:P,state:"REGISTERED",admission:"AWAITING_TRIAGE",queueState:null,recordedAt:"2026-12-22T08:00:00Z",answers:[],bookingReason:null,awaitingTriage:true,...x});
const answer=(status,body={})=>({status,json:async()=>body});

test("the walk-in of the demo is listed with its queue number, point and arrival time",()=>{
 const {rows,hidden}=parseWaitingArrivals({arrivals:[arrival({answers:[{value:"YES"},{value:"0",valueEn:"Fever",valueFr:"Fièvre"}]})]});
 assert.deepEqual(rows,[{arrivalId:A,caseId:A,patientId:P,queueNumber:1,arrivedAt:"2026-12-22T08:00:00Z",pointId:POINT,said:{en:"Fever",fr:"Fièvre"}}]);
 assert.equal(hidden,0);
});
test("a fee asked before triage and not yet paid is said with the arrival; an emergency, a deferral and a missing fee never wait",()=>{
 const owes=x=>parseWaitingArrivals({arrivals:[arrival(x)]}).rows[0].owes;
 assert.equal(owes({paymentState:"AWAITING_PAYMENT"}),true);
 for(const x of [{},{paymentState:"FEE_NOT_CONFIGURED"},{paymentState:"AWAITING_PAYMENT",paymentDeferred:true},{paymentState:"AWAITING_PAYMENT",visitType:"EMERGENCY"}])assert.equal(owes(x),undefined);
});
test("the service's own answer decides; the stored admission is used only when an older service does not say",()=>{
 assert.equal(parseWaitingArrivals({arrivals:[arrival({awaitingTriage:false})]}).rows.length,0,"sent to another point: the stored admission still says AWAITING_TRIAGE");
 const old=x=>{const a=arrival(x);delete a.awaitingTriage;return parseWaitingArrivals({arrivals:[a]}).rows.length;};
 assert.equal(old({}),1);assert.equal(old({admission:"AWAITING_PAYMENT"}),0);assert.equal(old({state:"CANCELLED"}),0);
});
test("longest wait first, one line per patient, and a patient outside the care scope is counted, never dropped in silence",()=>{
 const r=parseWaitingArrivals({arrivals:[arrival({arrivalId:B,patientId:Q,queueNumber:2,recordedAt:"2026-12-22T09:00:00Z"}),arrival(),arrival({arrivalId:POINT,recordedAt:"2026-12-22T10:00:00Z"}),arrival({arrivalId:Q,patientId:null})]});
 assert.deepEqual(r.rows.map(x=>x.arrivalId),[A,B]);assert.equal(r.hidden,1);
 assert.equal(parseWaitingArrivals({}),null,"an answer that is not the list is a failed read, not an empty list");
});
test("the waiting arrivals join the queue in the order the patients came, without those already in it",()=>{
 const {rows}=parseWaitingArrivals({arrivals:[arrival(),arrival({arrivalId:B,patientId:Q,recordedAt:"2026-12-22T09:00:00Z"})]});
 assert.deepEqual(withoutQueued(rows,[{patientId:P}]).map(x=>x.patientId),[Q]);
 const queue=[{k:1,arrivedAt:"2026-12-22T07:00:00Z"},{k:2,arrivedAt:"2026-12-22T08:30:00Z"}];
 assert.deepEqual(mergeByArrival(queue,rows).map(x=>x.k??x.arrivalId),[1,A,2,B]);
});
test("the ids come from the arrival, so every press names the same case, and the web service accepts them",()=>{
 assert.equal(caseIdOf(A),A);assert.equal(commandIdOf(A),"3f2a6c1e-8b4d-8e2f-9a1b-0c2d3e4f5a6b");
 assert.ok(parseArrival({patientId:P,caseId:caseIdOf(A),commandId:commandIdOf(A)}));
});
// Found on the demo, 26 December 2026: reception sent a patient as an emergency and the triage list showed "Awaiting triage" on its last page.
test("a patient reception sends as an emergency is marked, first in the list, and never asked to pay first",()=>{
 const {rows}=parseWaitingArrivals({arrivals:[arrival(),arrival({arrivalId:B,patientId:Q,queueNumber:2,recordedAt:"2026-12-22T09:00:00Z",visitType:"EMERGENCY"})]});
 assert.deepEqual(rows.map(r=>r.saidEmergency),[undefined,true]);
 assert.deepEqual(emergencyFirst(rows).map(r=>r.arrivalId),[B,A],"before who came earlier");
 const day=()=>"d",row=x=>({stage:"ARRIVED",arrivedAt:"2026-12-22T09:00:00Z",emergency:false,firstLook:null,...x});
 const early=row({arrivedAt:"2026-12-22T07:00:00Z"}),said=row({saidEmergency:true,paymentCleared:false});
 assert.equal(waitsForPayment(said),false);assert.equal(nextForTriage([early,said],"d",day),said,"Take next");
 assert.equal(parseWaitingArrivals({arrivals:[arrival(),arrival({arrivalId:B,recordedAt:"2026-12-22T09:00:00Z",visitType:"EMERGENCY"})]}).rows[0].saidEmergency,true,"a second ticket of the same patient keeps the mark");
});
test("the mark stays on the case opened from the arrival, until the nurse's own first look",()=>{
 const all=[arrival({visitType:"EMERGENCY",awaitingTriage:false}),arrival({arrivalId:B,visitType:"NEW_PROBLEM"}),null];
 assert.equal(saidEmergencyIn(all,A),true);assert.equal(saidEmergencyIn(all,A.toUpperCase()),true);assert.equal(saidEmergencyIn(all,B),false);assert.equal(saidEmergencyIn(null,A),false);
 assert.equal(showsEmergency({emergency:false,firstLook:null,saidEmergency:true}),true);
 assert.equal(showsEmergency({emergency:false,firstLook:"NO_EMERGENCY_SIGNS",saidEmergency:true}),false,"the nurse has looked");
 assert.equal(showsEmergency({emergency:false,firstLook:"EMERGENCY"}),true);assert.equal(showsEmergency({emergency:true}),true);assert.equal(showsEmergency({emergency:false}),false);
});
test("one ticket number and one waiting time on every triage screen: those of reception, before and after the case is opened",()=>{
 const arrivals=[arrival({queueNumber:1})],opened={caseId:A.toUpperCase(),arrivedAt:"2026-12-22T08:20:00Z"};
 assert.equal(ticketOf(arrivals,opened.caseId),"G-001","written as reception writes it");
 assert.equal(ticketOf(arrivals,Q),null);assert.equal(ticketOf(null,A),null);assert.equal(ticketOf([arrival({queueNumber:null})],A),null);
 assert.equal(cameAt(arrivals,opened),"2026-12-22T08:00:00Z","the arrival at reception, not the opening of the case");
 assert.equal(cameAt(arrivals,{caseId:A,arrivedAt:"2026-12-22T07:40:00Z"}),"2026-12-22T07:40:00Z","taken in first and registered later: the first time stands");
 assert.equal(cameAt([],opened),opened.arrivedAt);
 for(const f of ["components/nursing/NurseTriage.tsx","components/dashboards/triage/emergency/EmergencyWorkspace.tsx"]){const s=read("apps/web/"+f);assert.match(s,/ticketOf\(/,f);assert.match(s,/cameAt\(/,f);}
 assert.match(read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx"),/ticketNo\(a\.queueNumber\)/);
});
test("every triage list uses the mark for what it shows, never for the start steps",()=>{
 const nurse=read("apps/web/components/nursing/NurseTriage.tsx");
 assert.match(nurse,/const canStart=.*urgent\(r\)/);assert.doesNotMatch(nurse.match(/const canStart=.*/)[0],/said|shows/);
 assert.match(nurse,/const urgent=\(r:Row\)=>r\.emergency\|\|r\.firstLook==="EMERGENCY";/,"the service's own answer, unchanged");
 assert.match(nurse,/by\.filter\(showsEmergency\)/);
 for(const f of ["components/dashboards/nurse/NurseDashboard.tsx","components/dashboards/triage/emergency/EmergencyWorkspace.tsx","app/workforce/clinical/TriageQueueWorkspace.tsx"])assert.match(read("apps/web/"+f),/saidEmergency/,f);
});
/** A small service: keeps one case per id, and can lose the reply after recording. */
function service({lose=false,refuse=0,existing=null}={}){
 const cases=new Map(existing?[[existing,P]]:[]),posts=[];
 return {cases,posts,fetcher:async(url,init)=>{
  if(init.method!=="POST")return answer(200,{items:[...cases].map(([caseId,patientId])=>({caseId,patientId,stage:"ARRIVED"}))});
  const b=JSON.parse(init.body);posts.push(b);
  if(refuse)return answer(refuse);
  cases.set(b.caseId,b.patientId);
  if(lose)throw new TypeError("connection lost");
  return answer(200,{caseId:b.caseId,replay:false});
 }};
}
const waiting=parseWaitingArrivals({arrivals:[arrival()]}).rows[0];
test("Triage opens exactly that patient's case, once: double press, lost reply and a second nurse",async()=>{
 const one=service();
 const both=await Promise.all([openWaitingArrival(waiting,{fetcher:one.fetcher}),openWaitingArrival(waiting,{fetcher:one.fetcher})]);
 assert.deepEqual(both,[{kind:"opened",caseId:A},{kind:"opened",caseId:A}]);assert.equal(one.cases.size,1);
 const lost=service({lose:true});
 assert.deepEqual(await openWaitingArrival(waiting,{fetcher:lost.fetcher}),{kind:"opened",caseId:A});assert.equal(lost.cases.size,1);
 const taken=service({existing:B});
 assert.deepEqual(await openWaitingArrival(waiting,{fetcher:taken.fetcher}),{kind:"opened",caseId:B});assert.equal(taken.posts.length,0,"the patient's open case is opened, no second one is made");
});
test("a refusal is said in words, in both languages",async()=>{
 for(const [status,kind] of [[401,"signIn"],[403,"denied"],[404,"missing"],[409,"refused"],[503,"failed"]]){
  assert.equal((await openWaitingArrival(waiting,{fetcher:service({refuse:status}).fetcher})).kind,kind);
  assert.ok(WAITING_TEXT.en[kind]&&WAITING_TEXT.fr[kind]&&WAITING_TEXT.en[kind]!==WAITING_TEXT.fr[kind]);
 }
 assert.deepEqual(Object.keys(WAITING_TEXT.en),Object.keys(WAITING_TEXT.fr));
});
test("every triage list shows them, and the arrival panel offers no search the job is refused",()=>{
 for(const f of ["components/nursing/NurseTriage.tsx","components/dashboards/nurse/NurseDashboard.tsx","components/dashboards/triage/emergency/EmergencyWorkspace.tsx","app/workforce/clinical/TriageQueueWorkspace.tsx"])
  assert.match(read("apps/web/"+f),/useWaitingArrivals\(/,f);
 const queue=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");
 assert.ok(!queue.includes("PatientSearch"),"the triage jobs hold no patient:search");
 assert.match(queue,/<RecordArrival key=\{arriving\} patientId=\{arriving\} arrivalId=\{arrivingTicket\}/);
 const nurse=read("apps/web/components/nursing/NurseTriage.tsx");
 assert.ok(!nurse.includes("stations.length!==1"),"no or several stations never shut a patient out of triage");
 const java=read("services/clinical-core/src/main/java/org/medicuria/triage/ConsultationArrivalHttpHandler.java");
 assert.ok(java.includes('"awaitingTriage",untriaged.contains(r.arrivalId())')&&read("contracts/openapi/medicuria-m03-arrival-identify-v1.yaml").includes("awaitingTriage:"));
});
test("the list rests on the admission, never on who registered the patient; the desk right names a desk arrival",()=>{
 for(const channel of ["GATE","TRIAGE","SELF","APPOINTMENT"])assert.equal(parseWaitingArrivals({arrivals:[arrival({channel})]}).rows.length,1,channel);
 const java=read("services/clinical-core/src/main/java/org/medicuria/triage/ConsultationArrivalHttpHandler.java");
 const body=java.slice(java.indexOf("private String channel(TrustedAccessContext a)"));
 assert.ok(body.indexOf('return "GATE"')<body.indexOf('return "TRIAGE"'),"reception holds both rights");
});
test("a payment policy that is not set up is not said as a patient who has not paid",()=>{
 const src=readFileSync(new URL("../apps/web/components/nursing/NurseTriage.tsx",import.meta.url),"utf8");
 assert.match(src,/"payment_policy_not_configured"\)setToast\(t\.policyMissing\)/);assert.match(src,/"payment_not_cleared"\)setToast\(t\.payment\)/);
 assert.match(src,/policyMissing:"The hospital payment policy is not set up/);assert.match(src,/policyMissing:"La politique de paiement de l’hôpital n’est pas configurée/);
});
