// Reception in one press, 24 December 2026: "Save and send" makes the record, the arrival, the link and the way to the cashier; a failure in the
// middle is finished with one button, without a second record or a second arrival.
import test from "node:test";
import assert from "node:assert/strict";
import {load,mount,settle,press,change,button,serve,h} from "./one_press_harness.mjs";
const NEW="1f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",POINT="7f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",OTHER="8f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",Q="9f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",A="af2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
const point=(pointId,nameEn)=>({pointId,nameEn,nameFr:nameEn});
/** Reception, the registry and the consent service. `fail(name, turn)` says how a call goes wrong: "lost" is done but not answered. */
function hospital({fail=()=>null,arrivals=[]}={}){
 const s={calls:[],records:new Map(),arrivals:new Map(arrivals.map(a=>[a.arrivalId,a])),keys:new Map(),consents:new Map(),turns:{}};
 const once=(key,make)=>{if(!s.keys.has(key))s.keys.set(key,make());return s.keys.get(key);};
 s.names=()=>s.calls.map(c=>c.name);
 s.answer=(url,init)=>{
  const body=init?.body?JSON.parse(init.body):null;
  const does=(name,work)=>{s.calls.push({name,body});const turn=s.turns[name]=(s.turns[name]??0)+1,wrong=fail(name,turn);if(wrong&&wrong!=="lost")return wrong;const out=work();return wrong==="lost"?{status:502,body:{}}:out;};
  if(url.endsWith("/registry/proxy/search"))return {body:{items:[]}};
  if(url.endsWith("/registry/proxy/register"))return does("record",()=>({status:201,body:once(body.commandId,()=>{s.records.set(NEW,body);return {patientId:NEW};})}));
  if(url.includes("/registry/proxy/attributes/")&&body)return does("detail",()=>({status:201,body:{}}));
  if(url.includes("/registry/proxy/attributes/"))return {body:{items:[]}};
  if(url.includes("/registry/proxy/attribute-codes"))return {body:{items:[{codeKind:"CONTACT_TYPE",code:"PHONE",labelEn:"Phone",labelFr:"Téléphone",status:"ACTIVE",active:true}]}};
  if(url.includes("/registry/proxy/read/"))return {body:{patientId:NEW,legalName:"KNOWN PERSON",dateOfBirth:"1990-01-01",administrativeSex:"female",identityStatus:"VERIFIED"}};
  if(url.includes("care-consents")&&body)return does("consent",()=>{const key=new Headers(init.headers).get("idempotency-key");s.consents.set(key,body);return {status:201,body:{state:"ACTIVE"}};});
  if(url.includes("care-consents"))return {body:{required:false,guardianUnderAge:0}};
  if(url.endsWith("/triage/arrivals/questions"))return {body:{questions:[{questionId:Q,pointId:null,answerKind:"TEXT",active:true,position:1}]}};
  if(/\/triage\/arrivals\/[0-9a-f-]{36}\/identify$/.test(url))return does("identify",()=>{const a=s.arrivals.get(url.split("/").at(-2));
   if(a.state!=="AWAITING_IDENTITY")return {status:409,body:{code:"state_conflict"}};if(body.expectedRevision!==a.revision)return {status:409,body:{code:"stale_revision"}};
   Object.assign(a,{state:"REGISTERED",revision:a.revision+1,patientId:body.patientId,sent:body,...(body.paymentIntent==="SEND_TO_CASHIER"?{paymentState:"AWAITING_PAYMENT"}:{paymentDeferred:true})});return {body:a};});
  if(url.endsWith("/triage/arrivals")&&body)return does("arrival",()=>({status:201,body:{...once(body.commandId,()=>{const a={arrivalId:A.slice(0,-1)+s.arrivals.size,pointId:body.pointId,queueNumber:12+s.arrivals.size,state:"AWAITING_IDENTITY",revision:1,patientId:null,declaredName:body.name,answers:body.answers??[],channel:"TRIAGE",recordedAt:new Date().toISOString()};s.arrivals.set(a.arrivalId,a);return a;}),created:true}}));
  if(url.endsWith("/triage/arrivals"))return {body:{arrivals:[...s.arrivals.values()]}};
  return null;};
 return s;
}
const page=async(s,{view="register",params={},points=[point(POINT,"General")],lang="en"}={})=>{
 serve(s.answer);const went=[];
 const {ReceptionPage}=load("apps/web/components/dashboards/office/ReceptionPages.tsx");
 const ctx={lang,day:{kind:"ready",day:{arrivals:[...s.arrivals.values()],canIdentify:true,canRegister:true,points}},read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,href:()=>undefined,
  appts:{phase:"loading",rows:[],left:null},go:x=>went.push(x),charts:{},params:{get:k=>params[k]??null}};
 const p=await mount(h(ReceptionPage,{page:view,ctx}));await settle();return Object.assign(p,{went});};
const fill=async(p,{consent="",why="Fever"}={})=>{const set=(q,v)=>change(p.host.querySelector(q),v);
 await set("#rx-reg-fn","Person");await set("#rx-reg-gn","New");await set("#rx-reg-dob","01/02/1990");
 const sex=[...p.host.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value==="female"));await change(sex,"female");
 await set("[data-reception-id-type]","NONE");if(consent)await set("[data-reception-consent]",consent);if(why)await set("[data-reception-visit-reason]",why);};
// A consent left open is asked about once; the same button then saves without it.
const send=async(p,q="[data-reception-save-send]")=>{await press(p.host.querySelector(q));for(let i=0;i<8;i++)await settle();
 if(p.host.querySelector("[data-reception-consent-open]")){await press(p.host.querySelector(q));for(let i=0;i<8;i++)await settle();}};

test("a new patient: one page and one press make the record, the arrival, the link and the way to the cashier",async()=>{
 const s=hospital(),p=await page(s);
 assert.equal(p.host.querySelector("[data-reception-service-point]"),null,"a single consultation is not asked for");
 assert.equal(p.host.querySelector("[data-reception-payment-intent]").value,"SEND_TO_CASHIER");assert.equal(p.host.querySelector("[data-reception-visit-type]").value,"NEW_PROBLEM");
 assert.equal(p.host.querySelector("[data-reception-pay-later]"),null,"the reason for paying later shows only when it is chosen");
 await fill(p,{consent:"given"});await send(p);
 assert.deepEqual(s.names(),["record","arrival","identify","consent"],p.host.textContent.slice(-900));
 const a=[...s.arrivals.values()][0];assert.equal(a.patientId,NEW);assert.equal(a.declaredName,"New Person");assert.deepEqual(a.answers,[{questionId:Q,value:"Fever"}]);
 assert.deepEqual(a.sent,{expectedRevision:1,patientId:NEW,visitType:"NEW_PROBLEM",paymentIntent:"SEND_TO_CASHIER"});
 assert.match(p.host.textContent,/New Person was sent to the cashier\. Queue number G-012/);
 assert.equal(p.host.querySelector("#rx-reg-fn").value,"","the form is empty for the next person");assert.equal(p.host.querySelector("[data-reception-visit-reason]").value,"");assert.deepEqual(p.went,[]);
});
test("a missing reason is said before anything is recorded; Save only makes no visit",async()=>{
 const s=hospital(),p=await page(s);await fill(p,{why:""});await send(p);
 assert.deepEqual(s.names(),[]);assert.match(p.host.textContent,/Write the reason for the visit/);
 await send(p,"[data-reception-save-patient]");
 assert.deepEqual(s.names(),["record"]);assert.match(p.host.textContent,/No visit was opened today/);
});
for(const [name,step] of [["the arrival","arrival"],["the link","identify"]])test("the answer about "+name+" is lost: one button finishes, with one record and one arrival",async()=>{
 const s=hospital({fail:(n,turn)=>n===step&&turn===1?"lost":null}),p=await page(s);await fill(p);await send(p);
 assert.match(p.host.textContent,/The record is kept\. Still missing: today's visit \(no answer came\)|The record is kept\. Still missing: today's visit/);
 await press(p.host.querySelector("[data-reception-finish-rest]"));for(let i=0;i<8;i++)await settle();
 assert.equal(s.calls.filter(c=>c.name==="record").length,1);assert.equal(s.arrivals.size,1,"never a second arrival");
 assert.equal([...s.arrivals.values()][0].patientId,NEW);assert.match(p.host.textContent,/sent to the cashier/);assert.equal(p.host.querySelector("[data-reception-rest]"),null);
});
test("a consent that is not kept never holds back the visit, and is finished with its own key",async()=>{
 const s=hospital({fail:(n,turn)=>n==="consent"&&turn===1?{status:503,body:{}}:null}),p=await page(s);await fill(p,{consent:"given"});await send(p);
 assert.equal([...s.arrivals.values()][0].patientId,NEW,"the patient is already on the way");assert.match(p.host.textContent,/Still missing: the consent/);
 await press(p.host.querySelector("[data-reception-finish-rest]"));for(let i=0;i<8;i++)await settle();
 assert.equal(s.consents.size,1);assert.equal(s.calls.filter(c=>c.name==="identify").length,1);assert.equal(p.host.querySelector("[data-reception-rest]"),null);
});
const withPhone=async(fail,phone="677 00 00 00")=>{
 const s=hospital({fail}),answer=s.answer;
 // The registry's own word for a kind of contact, as the page reads it.
 s.answer=(url,init)=>url.includes("/registry/proxy/attribute-codes")?{body:{items:[{codeId:"1",codeKind:"CONTACT_USE",code:"PHONE",labelEn:"Phone",labelFr:"Téléphone",issuerRequired:false,status:"ACTIVE"}]}}:answer(url,init);
 const p=await page(s);await fill(p);await change(p.host.querySelector("#rx-reg-ph"),phone);await send(p);return {s,p};};
test("a phone the service refuses is offered again: corrected, it is sent as a new command, and the visit was not held back",async()=>{
 const {s,p}=await withPhone((n,turn)=>n==="detail"&&turn===1?{status:400,body:{error:"invalid_request"}}:null,"677 00 00 99");
 assert.equal([...s.arrivals.values()][0].patientId,NEW,"the patient is already on the way");
 assert.match(p.host.textContent,/Still missing: Phone/);const field=p.host.querySelector("[data-reception-rest-part=CONTACT]");assert.equal(field?.value,"677 00 00 99");
 await change(field,"677 11 22 33");await press(p.host.querySelector("[data-reception-finish-rest]"));for(let i=0;i<8;i++)await settle();
 const sent=s.calls.filter(c=>c.name==="detail").map(c=>c.body);
 assert.deepEqual(sent.map(b=>b.value),["677 00 00 99","677 11 22 33"]);assert.notEqual(sent[0].commandId,sent[1].commandId);
 assert.deepEqual(["record","arrival","identify"].map(n=>s.calls.filter(c=>c.name===n).length),[1,1,1]);assert.equal(p.host.querySelector("[data-reception-rest]"),null);
});
test("a phone whose answer was lost goes again with the same command; a refused one that is emptied is left out",async()=>{
 const lost=await withPhone((n,turn)=>n==="detail"&&turn===1?"lost":null);assert.equal(lost.p.host.querySelector("[data-reception-rest-part]"),null,"nothing to correct");
 await press(lost.p.host.querySelector("[data-reception-finish-rest]"));for(let i=0;i<8;i++)await settle();
 const sent=lost.s.calls.filter(c=>c.name==="detail").map(c=>c.body);assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);
 const no=await withPhone(n=>n==="detail"?{status:400,body:{error:"invalid_request"}}:null);
 await change(no.p.host.querySelector("[data-reception-rest-part=CONTACT]"),"");await press(no.p.host.querySelector("[data-reception-finish-rest]"));for(let i=0;i<8;i++)await settle();
 assert.equal(no.s.calls.filter(c=>c.name==="detail").length,1);assert.equal(no.p.host.querySelector("[data-reception-rest]"),null);
});
test("a visit the service refuses is corrected and sent without a second record",async()=>{
 const s=hospital({fail:(n,turn)=>n==="arrival"&&turn===1?{status:409,body:{code:"point_inactive"}}:null}),p=await page(s,{points:[point(POINT,"General"),point(OTHER,"Children")]});
 await fill(p);await change(p.host.querySelector("[data-reception-service-point]"),POINT);await send(p);await change(p.host.querySelector("[data-reception-service-point]"),OTHER);
 await press(p.host.querySelector("[data-reception-finish-rest]"));for(let i=0;i<8;i++)await settle();
 assert.equal(s.calls.filter(c=>c.name==="record").length,1);assert.equal([...s.arrivals.values()][0]?.pointId,OTHER);
});
test("a known patient: the visit stands ready and one press sends; an open ticket is never doubled",async()=>{
 const s=hospital(),p=await page(s,{view:"arrivals",params:{walkin:"1",patient:NEW}});
 await change(p.host.querySelector("[data-reception-visit-reason]"),"Cough");await press(p.host.querySelector("[data-reception-send-queue]"));for(let i=0;i<8;i++)await settle();
 assert.deepEqual(s.names(),["arrival","identify"]);assert.equal(p.went.length,1);assert.doesNotMatch(p.went[0],/patient=|name=/);await p.close();
 const open={...[...s.arrivals.values()][0],paymentState:"AWAITING_PAYMENT",admission:"AWAITING_PAYMENT",queueState:null},t=hospital({arrivals:[open]}),q=await page(t,{view:"arrivals",params:{walkin:"1",patient:NEW}});
 await change(q.host.querySelector("[data-reception-visit-reason]"),"Cough");await press(q.host.querySelector("[data-reception-send-queue]"));await settle();assert.deepEqual(t.names(),[]);
});
for(const lost of [false,true])test("a colleague registered the same person a moment before: one ticket stays"+(lost?", also when the answer to the removal is lost":""),async()=>{
 const s=hospital(),was=s.answer;s.answer=(url,init)=>{
  if(url.endsWith("/identify")&&!s.arrivals.has(OTHER)){s.arrivals.set(OTHER,{arrivalId:OTHER,pointId:POINT,queueNumber:3,state:"REGISTERED",revision:2,patientId:NEW,answers:[],channel:"TRIAGE",recordedAt:new Date().toISOString()});return {status:409,body:{code:"already_arrived"}};}
  if(url.endsWith("/cancel")){const a=s.arrivals.get(url.split("/").at(-2));a.state="CANCELLED";a.revision++;return s.loseCancel&&!s.lost?(s.lost=true,{status:503,body:{}}):{body:a};}
  return was(url,init);};
 s.loseCancel=lost;
 const p=await page(s,{view:"arrivals",params:{walkin:"1",patient:NEW}});await change(p.host.querySelector("[data-reception-visit-reason]"),"Cough");await press(p.host.querySelector("[data-reception-send-queue]"));for(let i=0;i<8;i++)await settle();
 assert.deepEqual([...s.arrivals.values()].filter(a=>a.state!=="CANCELLED").map(a=>a.queueNumber),[3]);assert.equal(p.went.length,1);
});
test("an appointment that names its patient asks no identity question: one press sends",async()=>{
 const a={arrivalId:A,pointId:POINT,queueNumber:7,state:"AWAITING_IDENTITY",revision:3,patientId:null,appointmentPatientId:NEW,declaredName:"KNOWN PERSON",answers:[],channel:"APPOINTMENT",recordedAt:new Date().toISOString()};
 const s=hospital({arrivals:[a]}),p=await page(s,{view:"identify",params:{arrival:A}});
 assert.equal(p.host.querySelector("[data-reception-same]"),null);await press(p.host.querySelector("[data-reception-send-queue]"));for(let i=0;i<4;i++)await settle();
 assert.deepEqual(s.names(),["identify"]);assert.equal(a.sent.patientId,NEW);assert.equal(a.sent.paymentIntent,"SEND_TO_CASHIER");
});
test("paying later belongs to an emergency and needs its reason",async()=>{
 const s=hospital(),p=await page(s,{lang:"fr"});await fill(p);await change(p.host.querySelector("[data-reception-payment-intent]"),"EMERGENCY_PAY_LATER");
 assert.equal(p.host.querySelector("[data-reception-visit-type]").value,"EMERGENCY");await send(p);assert.deepEqual(s.names(),[]);assert.match(p.host.textContent,/Enregistrer et envoyer/);
 await change(p.host.querySelector("[data-reception-pay-later]"),"Accident");await send(p);assert.equal([...s.arrivals.values()][0].sent.payLaterReason,"Accident");assert.match(p.host.textContent,/file du triage/);
});
/** The arrival service refuses a phone that is not one number, as ConsultationArrivalHttpHandler.phone does. */
const strictPhone=s=>{const was=s.answer;s.answer=(url,init)=>{const b=init?.body?JSON.parse(init.body):null;
 if(url.endsWith("/triage/arrivals")&&b?.phone&&!/^\+?[0-9 ]{6,20}$/.test(b.phone.replace(/[-./()]/g," ").replace(/ {2,}/g," ").trim()))return {status:400,body:{code:"invalid_request"}};return was(url,init);};return s;};
test("two phone numbers in one field: the record keeps them and the patient still reaches the queue",async()=>{
 const s=strictPhone(hospital()),p=await page(s);await fill(p);await change(p.host.querySelector("#rx-reg-ph"),"677 12 34 56 / 699 00 00 00");await send(p);
 assert.equal([...s.arrivals.values()][0]?.patientId,NEW,p.host.textContent.slice(-600));assert.equal(p.host.querySelector("[data-reception-rest]"),null);
});
test("one phone number still goes with the arrival",async()=>{
 const s=strictPhone(hospital()),p=await page(s);await fill(p);await change(p.host.querySelector("#rx-reg-ph"),"677-12-34-56");await send(p);
 assert.equal(s.calls.find(c=>c.name==="arrival").body.phone,"677 12 34 56");
});
test("a sign the service refuses in the reason is said before anything is recorded",async()=>{
 const s=hospital(),p=await page(s);await fill(p,{why:"Fever > 39"});await send(p);
 assert.deepEqual(s.names(),[]);assert.match(p.host.textContent,/without the signs/);
});
test("with several consultations none stands chosen: the desk chooses",async()=>{
 const s=hospital(),p=await page(s,{points:[point(OTHER,"Emergency consultation"),point(POINT,"General consultation 1")]});
 assert.equal(p.host.querySelector("[data-reception-service-point]").value,"");
});
test("no consultation fee is set: the desk says that the patient went to triage, not to the cashier",async()=>{
 const s=hospital(),was=s.answer;s.answer=(url,init)=>{const r=was(url,init);if(url.endsWith("/identify"))Object.assign([...s.arrivals.values()][0],{paymentState:"FEE_NOT_CONFIGURED"});return r;};
 const p=await page(s);await fill(p);await send(p);
 assert.match(p.host.textContent,/New Person is in the triage queue\. Queue number G-012/);assert.doesNotMatch(p.host.textContent,/was sent to the cashier/);
});
test("booking with an identity document: the kind of document is enough, no reference is typed",()=>{
 const {seenRef,NO_PROOF}=load("apps/web/components/dashboards/office/ReceptionWorkflows.tsx"),{proofBody}=load("apps/web/components/registry/IdentityProofIssue.tsx");
 const body=(kind,v)=>proofBody("BOOK",kind,{...NO_PROOF,...v,name:"",ref:seenRef({...NO_PROOF,...v})});
 assert.equal(body("DOCUMENT",{document:"PASSPORT"}).evidenceRef,"PASSPORT:SEEN-AT-DESK");assert.equal(body("GUARDIAN",{relation:"MOTHER"}).evidenceRef,"MOTHER:SEEN-AT-DESK");
 assert.equal(body("DOCUMENT",{}),null,"without the kind of document nothing is sent");
});
test("verify identity refused to the person who registered: the page says another person must do it, never that the record changed",async()=>{
 serve(url=>url.includes("/verify/")?{status:409,body:{status:409,code:"maker_checker_same_person"}}:{body:{items:[]}});
 const {VerifyForm,workflowText}=load("apps/web/components/dashboards/office/ReceptionWorkflows.tsx");
 const t=workflowText("en"),p=await mount(h(VerifyForm,{patientId:NEW,detail:{revision:1},t,onDone(){}}));
 await change(p.host.querySelector("select"),"PASSPORT");await change(p.host.querySelector("input"),"SYN123456");
 await press([...p.host.querySelectorAll("button")].find(b=>/^Verify$/.test(b.textContent.trim())));await settle();
 assert.match(p.host.textContent,/Another person must verify/);assert.doesNotMatch(p.host.textContent,/Someone changed this record/);
});
test("booking: a date of birth that is not the one of the record is said so, in both languages",()=>{
 const {workflowText}=load("apps/web/components/dashboards/office/ReceptionWorkflows.tsx");
 assert.match(workflowText("en").noMatchProof,/not what the record says/);assert.match(workflowText("fr").noMatchProof,/ne correspond pas au dossier/);
});
test("a message of the system is read in one language and has a sender in words; a colleague's own words stay whole",()=>{
 const {ownWords,noticeSender}=load("apps/web/lib/app-shell/notice-words.ts");
 // Texts as the services send them (DecisionNotices, AskerNotice, PortalStaffNotices, DeskNotices).
 for(const [both,en,fr] of [["Your request was approved / Votre demande a été approuvée","Your request was approved","Votre demande a été approuvée"],
  ["Leave: refused / Congé : refusé · Reason / Motif : ward A / bed 2","Leave: refused · Reason: ward A / bed 2","Congé : refusé · Motif : ward A / bed 2"],
  ["Booked appointments without their doctor / Rendez-vous sans leur médecin","Booked appointments without their doctor","Rendez-vous sans leur médecin"]]){
  assert.equal(ownWords(both,"en"),en);assert.equal(ownWords(both,"fr"),fr);}
 for(const whole of ["Beds 5 / 10 used","Ward A / bed 2","Hello"])assert.equal(ownWords(whole,"fr"),whole);
 assert.equal(ownWords("Give paracetamol / pas d’ibuprofène","en","staff-message"),"Give paracetamol / pas d’ibuprofène","nothing a person wrote is cut");
 assert.equal(noticeSender("M22_DECISION",null,"en"),"Automatic message");assert.equal(noticeSender("staff-message",null,"fr"),"Un collègue");assert.equal(noticeSender("staff-message","Sylvie Ekambi","fr"),"Sylvie Ekambi");
});
test("a notice of the system stored as a staff message is read in one language too; what a colleague wrote is never cut",()=>{
 const {noticeRef,noticeSender,ownWords}=load("apps/web/lib/app-shell/notice-words.ts");
 // Every internal message is stored with the template "staff-message": the server says which ones the system wrote (from_system).
 const title="Your request was approved / Votre demande a été approuvée",sys=m=>noticeRef({template_ref:"staff-message",...m});
 for(const m of [{from_system:true,title},{deep_link:"/workforce/my-profile",title},
  // A service that sends no mark: title and text are both whole sentences in English, then in French.
  {title:"A serious incident was reported / Un incident grave a été signalé",body:"Open the incident to read the report. / Ouvrez l’incident pour lire le rapport."}]){
  assert.doesNotMatch(ownWords(m.title,"en",sys(m)),/ \/ /);assert.doesNotMatch(ownWords(m.title,"fr",sys(m)),/ \/ /);
  assert.equal(noticeSender(sys(m),null,"en"),"Automatic message");assert.equal(noticeSender(sys(m),"Sylvie Ekambi","en"),"Sylvie Ekambi");}
 const typed={title:"Give paracetamol / Pas d’ibuprofène",body:"Give paracetamol / Pas d’ibuprofène"};
 assert.equal(ownWords(typed.title,"en",sys(typed)),typed.title);assert.equal(noticeSender(sys(typed),null,"en"),"A colleague");
 // Each shape the services write: value after a label, several lines, two lines, English only, a title in brackets.
 for(const [both,en,fr] of [
  ["Repair the lift · Due / Échéance : 3 Jan 2027","Repair the lift · Due: 3 Jan 2027","Repair the lift · Échéance : 3 Jan 2027"],
  ["Report / Rapport : Q3 a / b · Reason / Motif : late","Report: Q3 a / b · Reason: late","Rapport : Q3 a / b · Motif : late"],
  ["Stock request / Demande de stock SR-12 · Reason / Motif : none left","Stock request SR-12 · Reason: none left","Demande de stock SR-12 · Motif : none left"],
  ["From / Du 3 Jan to / au 5 Jan","From 3 Jan to 5 Jan","Du 3 Jan au 5 Jan"],
  ["Major incident alert / Alerte incident majeur","Major incident alert","Alerte incident majeur"],
  ["Incident / Incident : Bus\nPlace / Lieu : Akwa\nReason / Motif : crash","Incident: Bus\nPlace: Akwa\nReason: crash","Incident : Bus\nLieu : Akwa\nMotif : crash"],
  ["Your request was refused. Open the page to read the reason.\nVotre demande a été refusée. Ouvrez la page pour lire le motif.","Your request was refused. Open the page to read the reason.","Votre demande a été refusée. Ouvrez la page pour lire le motif."],
  ["Your request was refused: Refund\nReason: x\nVotre demande a été refusée : Remboursement\nMotif : x","Your request was refused: Refund\nReason: x","Votre demande a été refusée : Remboursement\nMotif : x"],
  ["Call a doctor now. / Appelez un médecin maintenant. (Check the mother now / Voir la mère maintenant)","Call a doctor now. (Check the mother now)","Appelez un médecin maintenant. (Voir la mère maintenant)"],
  ["Critical observation awaiting acknowledgement","Critical observation awaiting acknowledgement","Constantes vitales critiques en attente d’accusé de réception"],
  ["Blood bag does not match the patient / Poche de sang : discordance","Blood bag does not match the patient","Poche de sang : discordance"]]){
  assert.equal(ownWords(both,"en","system"),en);assert.equal(ownWords(both,"fr","system"),fr);}
 // A notice in one language whose second line is a label and a French job name stays whole.
 const one="A. Ekambi approved the request for B. Ngo.\nJob: Chef de service";assert.equal(ownWords(one,"en","system"),one);
});
for(const [name,answer,words] of [["empty",{body:{practitioners:[],limitedToDuty:false}},/staff list is empty/],["unread",{status:503,body:{code:"unavailable"}},/could not be read/]])
test("a new check-in point is made although the staff list is "+name+": the doctor is added later",async()=>{
 const s=serve(url=>url.includes("staff-candidates")?answer:url.endsWith("/questions")?{body:{questions:[]}}:url.endsWith("/points")?{body:{pointId:POINT,canManage:true,points:[]}}:{body:{items:[]}});
 const {PointWizard,workflowText}=load("apps/web/components/dashboards/office/ReceptionWorkflows.tsx");let said=null;
 const p=await mount(h(PointWizard,{points:[],lang:"en",t:workflowText("en"),onDone:m=>{said=m;}}));await settle();
 const next=async()=>{await press(p.host.querySelector("[data-point-wizard-next]"));await settle();},f=n=>p.host.querySelector('[data-point-field="'+n+'"]')??p.host.querySelector('[data-point-field="'+n+'"] input'),input=n=>{const e=f(n);return e.matches("input,select")?e:e.querySelector("input,select");};
 const first=n=>[...input(n).options].find(o=>o.value).value;
 await change(input("nameEn"),"Room 9");await change(input("nameFr"),"Salle 9");await change(input("department"),first("department"));await next();
 await change(input("block"),first("block"));await change(input("floor"),first("floor"));await change(input("door"),"14");await next();
 assert.match(p.host.textContent,words);await next();
 assert.doesNotMatch(p.host.textContent,/Choose the doctor/);await next();assert.match(p.host.textContent,/Added later/);
 assert.ok(p.host.querySelector("[data-reception-save-point]"),"the last step offers to create the point");void s;
});
