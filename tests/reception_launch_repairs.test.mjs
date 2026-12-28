// Reception, the faults of the launch test of 28 December 2026: service, saved message, payment state, telephone, consent, marked fields, search first.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load,mount,settle,press,change,serve,h} from "./one_press_harness.mjs";
const office="apps/web/components/dashboards/office/",NEW="1f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",POINT="7f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",ANC="8f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",Q="9f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",A="af2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
const POINTS=[{pointId:ANC,nameEn:"Antenatal care",nameFr:"Consultation prénatale"},{pointId:POINT,nameEn:"General consultation",nameFr:"Médecine générale"}];
const wait=async()=>{for(let i=0;i<8;i++)await settle();};
const arrival=(more={})=>({arrivalId:A,pointId:POINT,pointNameEn:"General consultation",pointNameFr:"Médecine générale",queueNumber:12,state:"REGISTERED",admission:null,queueState:null,revision:2,patientId:NEW,identified:true,
 declaredName:"New Person",answers:[],channel:"TRIAGE",recordedAt:new Date().toISOString(),visitType:"NEW_PROBLEM",paymentIntent:"SEND_TO_CASHIER",paymentState:null,...more});
/** Registry, arrivals and consent. `told`: what the arrivals say of the person once sent on. */
function desk({told={paymentState:"AWAITING_PAYMENT"},required=false}={}){
 const s={sent:[],arrivals:[],listed:0};
 s.answer=(url,init)=>{const body=init?.body?JSON.parse(init.body):null;
  if(url.endsWith("/registry/proxy/search"))return {body:{items:[]}};
  if(url.includes("/registry/proxy/page")){s.listed++;return {body:{items:[{patientId:NEW,identityStatus:"VERIFIED"}]}};}
  if(url.endsWith("/registry/proxy/register")){s.sent.push("record");return {status:201,body:{patientId:NEW}};}
  if(url.includes("attribute"))return {body:{items:[]}};
  if(url.includes("care-consents"))return body?(s.sent.push("consent"),{status:201,body:{state:"RECORDED"}}):{body:{required,guardianUnderAge:0}};
  if(url.endsWith("/arrivals/questions"))return {body:{questions:[{questionId:Q,pointId:null,answerKind:"TEXT",active:true,position:1}]}};
  if(url.endsWith("/identify")){s.sent.push("identify");Object.assign(s.arrivals[0],{state:"REGISTERED",patientId:NEW,paymentIntent:body.paymentIntent,...told});return {body:s.arrivals[0]};}
  if(url.endsWith("/triage/arrivals")&&body){s.sent.push("arrival");s.point=body.pointId;s.arrivals.push(arrival({state:"AWAITING_IDENTITY",patientId:null,pointId:body.pointId,revision:1}));return {status:201,body:{...s.arrivals[0],created:true}};}
  if(url.endsWith("/triage/arrivals"))return {body:{arrivals:s.arrivals}};
  return null;};
 return s;}
const open=async(s,{view="register",lang="en",points=POINTS,arrivals=[],params={}}={})=>{
 serve(s.answer);const {ReceptionPage}=load(office+"ReceptionPages.tsx");
 const ctx=list=>({lang,day:{kind:"ready",day:{arrivals:list,canIdentify:true,canRegister:true,points}},read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,href:()=>undefined,
  appts:{phase:"loading",rows:[],left:null},go(){},charts:{},params:{get:k=>params[k]??null}});
 const p=await mount(h(ReceptionPage,{page:view,ctx:ctx(arrivals)}));await wait();
 return Object.assign(p,{q:x=>p.host.querySelector(x),day:list=>p.show(h(ReceptionPage,{page:view,ctx:ctx(list)}))});};
const fill=async(p,{sex="female",service=POINT,consent="given",phone=""}={})=>{const set=(q,v)=>change(p.q(q),v);
 await set("#rx-reg-fn","Person");await set("#rx-reg-gn","New");await set("#rx-reg-dob","01/02/1990");
 await change([...p.host.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value==="female")),sex);
 await set("[data-reception-id-type]","NONE");if(consent)await set("[data-reception-consent]",consent);if(phone)await set("#rx-reg-ph",phone);
 if(service)await set("[data-reception-service-point]",service);await set("[data-reception-visit-reason]","Fever");};
const send=async p=>{await press(p.q("[data-reception-save-send]"));await wait();};

test("R1: no service stands chosen, and a visit without one is not sent",async()=>{
 const s=desk(),p=await open(s),service=()=>p.q("[data-reception-service-point]");
 assert.equal(service().value,"");assert.equal(service().getAttribute("aria-required"),"true");
 await fill(p,{service:""});await send(p);
 assert.deepEqual(s.sent,[]);assert.equal(service().getAttribute("aria-invalid"),"true");assert.equal(document.activeElement,service());
 await change(service(),POINT);assert.equal(service().getAttribute("aria-invalid"),null);await send(p);assert.equal(s.point,POINT);
});
for(const [lang,words] of [["en",/male, and Antenatal care is usually for women/],["fr",/sexe masculin et « Consultation prénatale » reçoit d’habitude des femmes/]])
test("R1: a man in antenatal care is asked about and can still be sent ("+lang+")",async()=>{
 const s=desk(),p=await open(s,{lang});await fill(p,{sex:"male",service:ANC});
 assert.match(p.q("[data-reception-sex-service]")?.textContent??"",words);
 await change(p.q("[data-reception-service-point]"),POINT);assert.equal(p.q("[data-reception-sex-service]"),null);
 await change(p.q("[data-reception-service-point]"),ANC);await send(p);assert.equal(s.point,ANC,"a warning, not a stop");
});
test("R2: after saving, the message, the number and the ticket stand above the form and take the focus",async()=>{
 const s=desk(),p=await open(s);await fill(p);await send(p);await p.day(s.arrivals);
 const done=p.q("[data-reception-done]");
 assert.match(done.textContent,/Patient saved.*sent to the cashier.*G-012/);assert.match(done.textContent,/Print queue ticket/);
 assert.equal(document.activeElement,done);assert.ok(done.compareDocumentPosition(p.q("#rx-reg-fn"))&4,"before the form");
});
test("R3: while billing has not answered nobody stands as Waiting with Call; once it has, its answer stands",async()=>{
 const s=desk(),p=await open(s,{view:"arrivals",arrivals:[arrival()]}),row=()=>p.q("tbody tr").textContent;
 assert.match(row(),/Payment being checked/);assert.doesNotMatch(row(),/Waiting/);assert.equal(p.q("[data-reception-queue=CALL]"),null);
 await p.day([arrival({paymentState:"AWAITING_PAYMENT"})]);assert.match(row(),/At cashier/);
 await p.day([arrival()]);assert.match(row(),/Waiting/,"silence after an answer means paid");
});
test("R3: the check never lasts: one minute later, for an older arrival or an emergency the service's own state stands",()=>{
 const {paymentUnread,receptionStage}=load(office+"reception-kit.tsx"),now=Date.now(),id=n=>A.slice(0,-1)+n;
 assert.equal(paymentUnread(arrival({arrivalId:id(1)}),now),true);assert.equal(paymentUnread(arrival({arrivalId:id(1)}),now+61_000),false);
 assert.equal(receptionStage(arrival({arrivalId:id(2),recordedAt:new Date(now-600_000).toISOString()})),"REGISTERED");
 assert.equal(paymentUnread(arrival({arrivalId:id(3),visitType:"EMERGENCY"}),now),false);
 assert.equal(paymentUnread(arrival({arrivalId:id(4),queueState:"WAITING",admission:"QUEUED"}),now),false);
});
test("R4: what is a telephone",async()=>{
 const {looksLikeTelephone:ok}=await import("../apps/web/lib/registry/telephone.mjs");
 for(const yes of ["677123456","6 77 12 34 56","233 42 18 90 11".slice(0,12),"+237 677 12 34 56","00237677123456","237677123456","677-12-34-56","+33 6 12 34 56 78","0044 20 7946 0958","677 12 34 56 / 699 00 00 00"])assert.equal(ok(yes),true,yes);
 for(const no of ["abc12","12","677 abc","12345","577123456","+237 12","+237 5771234567","677 12 34 56 / abc",""])assert.equal(ok(no),false,no);
});
test("R4: a word instead of a phone is refused beside its field; an empty phone is accepted",async()=>{
 const s=desk(),p=await open(s);await fill(p,{phone:"abc12"});await send(p);
 assert.deepEqual(s.sent,[]);assert.match(p.q("#rx-reg-ph-error").textContent,/telephone number/);
 await change(p.q("#rx-reg-ph"),"");await send(p);assert.equal(s.sent[0],"record");
});
for(const [lang,words] of [["en",/Does the patient agree/],["fr",/Le patient accepte-t-il/]])
test("R5: consent left open is asked about once and never blocks ("+lang+")",async()=>{
 const s=desk(),p=await open(s,{lang});await fill(p,{consent:""});await send(p);
 assert.deepEqual(s.sent,[]);assert.match(p.q("[data-reception-consent-open]").textContent,words);assert.equal(document.activeElement,p.q("[data-reception-consent]"));
 await send(p);assert.deepEqual(s.sent,["record","arrival","identify"]);
});
test("R5: an emergency is not asked about consent",async()=>{
 const s=desk(),p=await open(s);await fill(p,{consent:""});await change(p.q("[data-reception-visit-type]"),"EMERGENCY");await send(p);assert.equal(s.sent[0],"record");
});
test("R6: every wrong field is marked at once with its message, and the first takes the focus",async()=>{
 const s=desk(),p=await open(s);await change(p.q("#rx-reg-ph"),"abc12");await send(p);
 const wrong=[...p.host.querySelectorAll('[aria-invalid="true"]')];
 assert.deepEqual(wrong.map(e=>e.getAttribute("aria-describedby")),["fn","gn","dob","sex","ph","idt"].map(k=>"rx-reg-"+k+"-error").concat(["rx-visit-point-error","rx-visit-why-error"]));
 for(const e of wrong)assert.ok(document.getElementById(e.getAttribute("aria-describedby"))?.textContent,"a message beside the field");
 assert.equal(document.activeElement.id,"rx-reg-fn");assert.match(p.host.querySelector("p[role=alert]").textContent,/8 fields/);
 await change(p.q("#rx-reg-gn"),"New");assert.equal(p.q("#rx-reg-fn").getAttribute("aria-invalid"),null,"one name is enough");
});
test("R7: nobody is listed as a matching patient before a search",async()=>{
 const s=desk(),p=await open(s);
 assert.equal(p.q("#rx-reg-parent"),null);assert.equal(s.listed,0,"the hospital's list is not even read");
 serve((url,init)=>url.endsWith("/registry/proxy/search")?{body:{items:[{patientId:NEW,identityStatus:"VERIFIED"}]}}:s.answer(url,init));
 await change(p.q("#rx-reg-parent-name"),"Mother");await press(p.q("[data-patient-picker=rx-reg-parent] button.button-secondary"));await wait();
 assert.ok([...p.q("#rx-reg-parent").options].some(o=>o.value===NEW));
});
test("the service did not say where the person goes: the desk does not guess",async()=>{
 for(const [lang,words] of [["en",/New Person is registered\. Queue number G-012\. The list shows where to go next/],["fr",/New Person est enregistré\(e\)\. Numéro G-012/]]){
  const s=desk({told:{}}),p=await open(s,{lang});await fill(p);await send(p);
  const said=p.q("[data-reception-done]").textContent;assert.match(said,words);assert.doesNotMatch(said,/cashier|caisse/);await p.close();}
});
test("an earlier press was kept and its answer lost: the page still says where the person goes",async()=>{
 const {sendVisit}=load(office+"visit-job.ts"),now=arrival({paymentState:"AWAITING_PAYMENT",revision:3});
 serve((url,init)=>init?.body?{status:409,body:{code:"stale_revision"}}:{body:{arrivals:[now]}});
 const r=await sendVisit({patientId:NEW,ticket:null,arrival:{id:A,revision:2,number:12,pointId:POINT},pointId:POINT,type:"NEW_PROBLEM",pay:"SEND_TO_CASHIER",later:""});
 assert.deepEqual(r,{ok:true,number:12,to:"cashier"});
});

/* Second group: the appointment form, the slip, the early check for an existing record, the task state and the check-in points. */
const form=async(answer,lang="en")=>{serve(answer);const {BookForm,workflowText}=load(office+"ReceptionWorkflows.tsx");
 const p=await mount(h(BookForm,{lang,t:workflowText(lang),timeZone:"Africa/Douala",onDone(){}}));await wait();return Object.assign(p,{q:x=>p.host.querySelector(x)});};
const services=(url,listed)=>url.includes("/resources/page")?{body:{items:["Clinic","Eyes"].map((n,i)=>({id:A.slice(0,-1)+i,resource_type:"CLINIC",status:"ACTIVE",name_en:n,name_fr:n}))}}
 :url.includes("identity-proof-settings")?{body:{evidenceKinds:"DOCUMENT,DEMOGRAPHICS",documentTypes:"PASSPORT|Passport|Passeport"}}:url.includes("/registry/proxy/page")?(listed?.push(url),{body:{items:[{patientId:NEW,identityStatus:"VERIFIED"}]}})
 :url.endsWith("/registry/proxy/search")?{body:{items:[{patientId:NEW,identityStatus:"VERIFIED"}]}}:url.includes("/registry/proxy/read/")?{body:{patientId:NEW,legalName:"ABENA TEST"}}:url.includes("attribute")?{body:{items:[]}}:null;
for(const [lang,optional] of [["en",/Reason \(optional\)/],["fr",/Motif \(facultatif\)/]])test("R15: needed fields are marked, all missing ones are said at once, and the reason is optional ("+lang+")",async()=>{
 const p=await form(services,lang);await press(p.q("[data-reception-run]"));await wait();
 assert.deepEqual([...p.host.querySelectorAll('[aria-invalid="true"]')].map(e=>e.id),["rx-book-patient-name","rx-proof","rx-book-service","rx-book-time"]);
 for(const id of ["rx-proof","rx-book-service","rx-book-time"]){assert.match(p.q("#"+id).closest("label").textContent,/ \*/);assert.ok(p.q("#"+id+"-error").textContent);}
 assert.equal(document.activeElement.id,"rx-book-patient-name");assert.match(p.q("#rx-book-reason").closest("label").textContent,optional);
});
test("R16: the extra identity box comes after the drawn fields, so none of them moves",async()=>{
 const p=await form(services),order=()=>[...p.host.querySelectorAll(".cx-fields select,.cx-fields input:not([type=hidden])")].map(e=>e.id).filter(Boolean),before=order();
 await change(p.q("#rx-proof"),"0");const after=order().slice(0,before.length);
 assert.deepEqual(after,before);const box=[...p.host.querySelectorAll("select")].find(e=>[...e.options].some(o=>o.value==="PASSPORT"));
 assert.ok(p.q("#rx-book-reason").compareDocumentPosition(box)&4,"after the reason");
});
test("R27: the patient box lists nobody before two letters are typed",async()=>{
 const listed=[],p=await form(url=>services(url,listed)),box=p.q("#rx-book-patient-name");
 await press(box);await wait();assert.deepEqual(listed,[]);assert.equal(p.host.querySelectorAll("[role=option]").length,0);assert.match(p.q("#rx-book-patient-status").textContent,/at least 2 letters/);
 await change(box,"Ab");await new Promise(r=>setTimeout(r,450));await wait();assert.equal(p.host.querySelectorAll("[role=option]").length,1);
});
test("R20: a record with the same name is shown as soon as name and date of birth are typed; the full check is still made at saving",async()=>{
 const s=desk(),searches=[],was=s.answer;let phone=[];
 s.answer=(url,init)=>{if(url.endsWith("/registry/proxy/search")){const b=JSON.parse(init.body);searches.push(b);return {body:{items:b.phone?phone:[{patientId:NEW,identityStatus:"VERIFIED"}]}};}
  if(url.includes("/registry/proxy/read/"))return {body:{patientId:url.split("/").at(-1),legalName:"NEW PERSON",dateOfBirth:"1990-02-01",administrativeSex:"female",identityStatus:"VERIFIED"}};return was(url,init);};
 const p=await open(s);await change(p.q("#rx-reg-gn"),"New");await change(p.q("#rx-reg-fn"),"Person");await new Promise(r=>setTimeout(r,900));await wait();
 assert.equal(searches.length,0,"not on the name alone");
 await change(p.q("#rx-reg-dob"),"01/02/1990");await new Promise(r=>setTimeout(r,900));await wait();
 const who=p.q("[data-reception-card=who]");assert.match(who.textContent,/A record with this name or phone exists/);assert.ok(who.querySelector("table"),"the record stands beside the name");
 const other="6f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";phone=[{patientId:other,identityStatus:"VERIFIED"}];
 await fill(p,{phone:"677123456"});await new Promise(r=>setTimeout(r,900));await wait();await press(p.q(".rc-tick input"));await send(p);
 assert.deepEqual(s.sent,[],"another record with this phone was not shown yet: asked again");
 await press(p.q(".rc-tick input"));await send(p);assert.equal(s.sent[0],"record");
});
test("R23: the task says the number of provisional records, as the Patients page does",async()=>{
 serve(url=>url.endsWith("/registry/proxy/counts")?{body:{total:5,byState:{VERIFIED:3,PROVISIONAL:2},bySex:{}}}:null);
 const {ReceptionPage}=load(office+"ReceptionPages.tsx");
 const ctx={lang:"en",day:{kind:"ready",day:{arrivals:[],canIdentify:true,canRegister:true,points:[]}},read:async()=>{},points:{kind:"loading"},loaded:{provisional:{phase:"ready",body:{items:[],total:0}}},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,href:()=>undefined,appts:{phase:"loading",rows:[],left:null},go(){},charts:{},params:{get:()=>null}};
 const p=await mount(h(ReceptionPage,{page:"tasks",ctx}));await wait();
 const row=[...p.host.querySelectorAll("tr")].find(r=>/provisional/.test(r.textContent));assert.match(row.textContent,/\(2\)/);assert.match(row.textContent,/To do/);
});
test("R19: no empty box and no words before the print is recorded; the recorded print carries its code",()=>{
 const {stampSheets,PRINT_CSS}=load("apps/web/components/print/print-engine.ts");
 assert.match(PRINT_CSS,/\.mp-wait\{visibility:hidden\}/);
 const root=document.createElement("div");root.innerHTML='<div class="mc-lh-qr mp-wait" data-scan="Scan to verify"><span class="mc-lh-qr-box"></span></div><b class="mp-scan mp-wait">Scan to verify</b>';
 const plain=root.cloneNode(true);plain.querySelector("b").dataset.codeWords="Verification code";
 stampSheets(plain,{copyNumber:1,verificationCode:"ABC123"},null,"Scan to verify",null);
 assert.equal(plain.querySelector("b").textContent,"Verification code");assert.equal(plain.querySelector(".mc-lh-qr").textContent,"ABC123");
 stampSheets(root,{copyNumber:1,verificationCode:"ABC123"},"https://hospital.test/v/ABC123","Scan to verify",null);
 assert.equal(root.querySelector(".mp-wait"),null);assert.match(root.querySelector(".mc-lh-qr img").src,/^data:image/);
});
test("R26: a point with many staff shows how many, and the names open under it",()=>{
 const desk=readFileSync(new URL("../apps/web/components/dashboards/office/ReceptionDesk.tsx",import.meta.url),"utf8");
 assert.match(desk,/f:staffCell\}/);assert.match(desk,/<details className="rc-staff"[^>]*><summary>\{words\}<\/summary>\{names\}/);
 assert.match(desk,/"médecin":"doctor"/);assert.match(desk,/"infirmier":"nurse"/);
});
