// Reception desk, second round of the launch test of 28 December 2026 (R1 to R6, R8, R9, R14 to R16, R28): the pure checks, the pages rendered against a
// small service written here, and what the source must say. No browser and no server.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {load,mount,settle,press,change,serve,h,dom} from "./one_press_harness.mjs";
import {PAY_SETTLE_MS,payAwaited,phoneProblem,serviceSexMismatch} from "../apps/web/lib/consultation/desk-checks.mjs";

const read=name=>readFileSync(fileURLToPath(new URL("../apps/web/components/dashboards/office/"+name,import.meta.url)),"utf8");
const pages=read("ReceptionPages.tsx"),flows=read("ReceptionWorkflows.tsx"),desk=read("ReceptionDesk.tsx");
/** The source of one function, from its declaration to the next top-level declaration. */
const part=(src,start)=>{const at=src.indexOf(start);assert.ok(at>=0,"missing: "+start);const end=src.slice(at+start.length).search(/\r?\n(?:export )?(?:async )?(?:function|const|type) /);return src.slice(at,end<0?undefined:at+start.length+end);};

/* ---------------- the pure checks ---------------- */
test("R4: a phone number is digits, 6 to 15 of them; letters are refused, an empty box is no number",()=>{
 for(const bad of ["abc12","677 abc","677112233 husband","++237677112233"])assert.equal(phoneProblem(bad),"chars",bad);
 for(const bad of ["12345","1234567890123456","1 / 2","677112233 / 699000000 / 655000000 / 644000000"])assert.equal(phoneProblem(bad),"length",bad);
 for(const good of [""," ","677112233","677 11 22 33","677-11-22-33","+237 6 77 11 22 33","(237) 677.11.22.33","677 12 34 56 / 699 00 00 00","677112233, 699000000"])assert.equal(phoneProblem(good),"",good);
 assert.equal(phoneProblem(null),"");assert.equal(phoneProblem(undefined),"");
});
test("R1: a service for women is not for a man, in English or French; nothing is said of an ordinary service or an unrecorded sex",()=>{
 for(const name of ["Antenatal care","Consultation prénatale","Maternity","Maternité","Obstetrics","Gynécologie","Gynaecology","Gynecology","Postnatal clinic","Sage-femme","ANC","CPN"])
  {assert.equal(serviceSexMismatch("male",name),true,name);assert.equal(serviceSexMismatch("female",name),false,name);}
 for(const name of ["General consultation 1","Paediatrics","Emergency","Urology","Dental","Cancérologie","France"])
  {assert.equal(serviceSexMismatch("male",name),false,name);assert.equal(serviceSexMismatch("female",name),false,name);}
 assert.equal(serviceSexMismatch("female","Andrology"),true);assert.equal(serviceSexMismatch("male","Andrologie"),false);
 assert.equal(serviceSexMismatch("male","General","Consultation prénatale"),true,"either language of the name counts");
 for(const none of ["",null,undefined,"unknown"])assert.equal(serviceSexMismatch(none,"Antenatal care"),false,"a sex that is not recorded is never a mismatch");
 assert.equal(serviceSexMismatch("male"),false);
});
test("R3: the payment of a visit just sent is unknown until the read answers, and for half a minute at most",()=>{
 const sent={state:"REGISTERED",patientId:"p",queueState:null,paymentState:null,paymentDeferred:false,admission:null},at=1_000_000;
 assert.equal(payAwaited(sent,at,at+2000),true);
 assert.equal(payAwaited(sent,at,at+PAY_SETTLE_MS),false,"a hospital that charges at triage never answers: the list is believed after the wait");
 assert.equal(payAwaited(sent,undefined,at),false,"a visit another desk sent is shown as the read says");
 assert.equal(payAwaited({...sent,paymentState:"AWAITING_PAYMENT"},at,at+2000),false);
 assert.equal(payAwaited({...sent,paymentState:"FEE_NOT_CONFIGURED"},at,at+2000),false);
 assert.equal(payAwaited({...sent,admission:"AWAITING_PAYMENT"},at,at+2000),false);
 assert.equal(payAwaited({...sent,queueState:"WAITING"},at,at+2000),false);
 assert.equal(payAwaited({...sent,paymentDeferred:true},at,at+2000),false);
 assert.equal(payAwaited({...sent,state:"CANCELLED"},at,at+2000),false);
 assert.equal(payAwaited(null,at,at),false);
});

/* ---------------- the pages, rendered ---------------- */
const NEW="1f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",GENERAL="7f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",ANTENATAL="8f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",Q="9f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",A="af2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
const TWO=[{pointId:ANTENATAL,nameEn:"Antenatal care",nameFr:"Consultation prénatale"},{pointId:GENERAL,nameEn:"General consultation",nameFr:"Consultation générale"}];
const ONE=[TWO[1]];
/** Reception, the registry and the consent service, as much of them as these pages ask. `sex`: the sex of the record that is read. */
function hospital({sex="female"}={}){
 const s={calls:[],arrivals:new Map(),keys:new Map()};
 const once=(key,make)=>{if(!s.keys.has(key))s.keys.set(key,make());return s.keys.get(key);};
 s.names=()=>s.calls.map(c=>c.name);
 s.answer=(url,init)=>{
  const body=init?.body?JSON.parse(init.body):null,does=(name,work)=>{s.calls.push({name,body});return work();};
  if(url.endsWith("/registry/proxy/search"))return {body:{items:[]}};
  if(url.endsWith("/registry/proxy/register"))return does("record",()=>({status:201,body:once(body.commandId,()=>({patientId:NEW}))}));
  if(url.includes("/registry/proxy/attributes/")&&body)return does("detail",()=>({status:201,body:{}}));
  if(url.includes("/registry/proxy/attributes/"))return {body:{items:[]}};
  if(url.includes("/registry/proxy/attribute-codes"))return {body:{items:[{codeId:"1",codeKind:"CONTACT_USE",code:"PHONE",labelEn:"Phone",labelFr:"Téléphone",issuerRequired:false,status:"ACTIVE"}]}};
  if(url.includes("/registry/proxy/read/"))return {body:{patientId:NEW,legalName:"KNOWN PERSON",dateOfBirth:"1990-01-01",administrativeSex:sex,identityStatus:"VERIFIED"}};
  if(url.includes("care-consents")&&body)return does("consent",()=>({status:201,body:{state:"ACTIVE"}}));
  if(url.includes("care-consents"))return {body:{required:false,guardianUnderAge:0}};
  if(url.endsWith("/triage/arrivals/questions"))return {body:{questions:[{questionId:Q,pointId:null,answerKind:"TEXT",active:true,position:1}]}};
  if(/\/triage\/arrivals\/[0-9a-f-]{36}\/identify$/.test(url))return does("identify",()=>{const a=s.arrivals.get(url.split("/").at(-2));Object.assign(a,{state:"REGISTERED",revision:a.revision+1,patientId:body.patientId,paymentIntent:body.paymentIntent});return {body:a};});
  if(url.endsWith("/triage/arrivals")&&body)return does("arrival",()=>({status:201,body:{...once(body.commandId,()=>{const a={arrivalId:A,pointId:body.pointId,pointNameEn:"General consultation",pointNameFr:"Consultation générale",queueNumber:12,state:"AWAITING_IDENTITY",revision:1,patientId:null,declaredName:body.name,answers:body.answers??[],channel:"GATE",admission:null,queueState:null,recordedAt:new Date().toISOString()};s.arrivals.set(a.arrivalId,a);return a;}),created:true}}));
  if(url.endsWith("/triage/arrivals"))return {body:{arrivals:[...s.arrivals.values()]}};
  if(url.includes("/queue"))return {body:{entries:[]}};
  return null;};
 return s;
}
const page=async(s,{view="register",params={},points=ONE,lang="en"}={})=>{
 serve(s.answer);const went=[];
 const {ReceptionPage}=load("apps/web/components/dashboards/office/ReceptionPages.tsx");
 const ctx={lang,day:{kind:"ready",day:{arrivals:[...s.arrivals.values()],canIdentify:true,canRegister:true,points}},read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,href:()=>undefined,
  appts:{phase:"loading",rows:[],left:null},go:x=>went.push(x),charts:{},params:{get:k=>params[k]??null}};
 const p=await mount(h(ReceptionPage,{page:view,ctx}));await settle();return Object.assign(p,{went});};
const q=(p,sel)=>p.host.querySelector(sel);
const sexBox=p=>[...p.host.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value==="female"));
/** The form as a careful desk fills it. `sex`, `consent` and `why` may be left out. */
const fill=async(p,{sex="female",consent="given",why="Fever"}={})=>{
 await change(q(p,"#rx-reg-fn"),"Person");await change(q(p,"#rx-reg-gn"),"New");await change(q(p,"#rx-reg-dob"),"01/02/1990");
 if(sex)await change(sexBox(p),sex);await change(q(p,"[data-reception-id-type]"),"NONE");
 if(consent)await change(q(p,"[data-reception-consent]"),consent);if(why&&q(p,"[data-reception-visit-reason]"))await change(q(p,"[data-reception-visit-reason]"),why);};
const pressed=async(p,sel)=>{await press(q(p,sel));for(let i=0;i<8;i++)await settle();};
const invalid=p=>[...p.host.querySelectorAll("[aria-invalid=true]")].map(e=>e.id);

test("R1: with several consultations none stands chosen, and nothing is recorded until one is",async()=>{
 const s=hospital(),p=await page(s,{points:TWO});
 const service=q(p,"[data-reception-service-point]");
 assert.equal(service.value,"","the list starts at Choose, not at Antenatal care");assert.equal(service.options[0].textContent,"Choose");assert.equal(service.getAttribute("aria-required"),"true");
 await fill(p);await pressed(p,"[data-reception-save-send]");
 assert.deepEqual(s.names(),[],"no record and no arrival without a service");
 assert.match(q(p,"[data-reception-register-wrong]").textContent,/service/i);assert.equal(dom.window.document.activeElement?.id,"rx-visit-point","the page moves to the service");
 await change(q(p,"[data-reception-service-point]"),GENERAL);await pressed(p,"[data-reception-save-send]");
 assert.deepEqual(s.names().slice(0,3),["record","arrival","identify"]);assert.equal([...s.arrivals.values()][0].pointId,GENERAL);
});
test("R1: a hospital with one consultation is still not asked which",async()=>{
 const p=await page(hospital(),{points:ONE});assert.equal(q(p,"[data-reception-service-point]"),null);
});
test("R1: a man and Antenatal care: the page says so, in English and French; a woman is told nothing",async()=>{
 for(const [lang,said] of [["en",/for women.*recorded as male/],["fr",/réservé aux femmes.*enregistré comme homme/]]){
  const p=await page(hospital(),{points:TWO,lang});await fill(p,{sex:"male"});
  assert.equal(q(p,"[data-reception-sex-service]"),null,"nothing before a service is chosen");
  await change(q(p,"[data-reception-service-point]"),ANTENATAL);
  assert.match(q(p,"[data-reception-sex-service]")?.textContent??"",said);assert.ok(q(p,"[data-reception-sex-service] [role=alert]"));
  await change(q(p,"[data-reception-service-point]"),GENERAL);assert.equal(q(p,"[data-reception-sex-service]"),null);
  await change(q(p,"[data-reception-service-point]"),ANTENATAL);await change(sexBox(p),"female");assert.equal(q(p,"[data-reception-sex-service]"),null);
  await p.close();
 }
});
test("R1: a registered man checked in today is warned too, from the sex of his record",async()=>{
 const p=await page(hospital({sex:"male"}),{view:"arrivals",points:TWO,params:{walkin:"1",patient:NEW}});
 assert.equal(q(p,"[data-reception-service-point]").value,"");
 await change(q(p,"[data-reception-service-point]"),ANTENATAL);assert.match(q(p,"[data-reception-sex-service]")?.textContent??"",/for women/);
});
test("R1: a walk-in is given no service by itself",()=>{
 const form=part(pages,"function WalkInForm(");
 assert.match(form,/point=picked\?\?usualPoint\(points\)/);assert.match(form,/<option value="">\{t\.choose\}<\/option>/);
 assert.match(part(pages,"const usualPoint="),/points\.length===1\?usualRoom\(points\):""/);
});
test("R2, R28: what was saved stands above the emptied form, with the ticket's number, and the page moves to it",async()=>{
 const s=hospital(),p=await page(s);await fill(p);await pressed(p,"[data-reception-save-send]");
 const result=q(p,"[data-reception-register-result]"),who=q(p,"[data-reception-card=who]");
 assert.ok(result,"the result block");assert.match(result.textContent,/Patient saved: .*New Person was sent to the cashier\. Queue number G-012/);
 assert.ok(result.compareDocumentPosition(who)&dom.window.Node.DOCUMENT_POSITION_FOLLOWING,"the result stands before the first card of the form");
 assert.equal(dom.window.document.activeElement,result,"the page moves to the result");assert.equal(result.getAttribute("tabindex"),"-1");
 assert.equal(q(p,"#rx-reg-fn").value,"","the form is empty for the next person");
 assert.match(q(p,"[data-reception-register-result] a[href*='desk=patients']")?.getAttribute("href")??"",new RegExp("patient="+NEW));
 assert.equal(q(p,"[data-reception-go=saved-visit]")??q(p,"[data-reception-register-result] a[href*='walkin=1']"),null,"a visit was opened: it is not offered again");
});
test("R28: Save only says so at the top and offers the record and a visit",async()=>{
 const s=hospital(),p=await page(s);await fill(p);await pressed(p,"[data-reception-save-patient]");
 const result=q(p,"[data-reception-register-result]");
 assert.deepEqual(s.names().filter(n=>n==="arrival"),[]);assert.match(result.textContent,/Patient saved: .*No visit was opened today/);
 assert.ok(q(p,"[data-reception-register-result] a[href*='desk=patients'][href*='"+NEW+"']"),"Open the record");
 assert.match(q(p,"[data-reception-register-result] a[href*='walkin=1']")?.getAttribute("href")??"",new RegExp("patient="+NEW),"Open a visit today");
 assert.match(result.textContent,/Open a visit today/);
});
test("R4: \"abc12\" is not a phone number: nothing is recorded and the box is marked",async()=>{
 for(const [box,said] of [["#rx-reg-ph",/Write the phone number in digits only/],["#rx-reg-kph",/next of kin’s phone number in digits only/]]){
  const s=hospital(),p=await page(s);await fill(p);await change(q(p,box),"abc12");await pressed(p,"[data-reception-save-send]");
  assert.deepEqual(s.names(),[]);assert.match(q(p,"[data-reception-register-wrong]").textContent,said);assert.deepEqual(invalid(p),[box.slice(1)]);
  await change(q(p,box),"677 11 22 33");assert.deepEqual(invalid(p),[],"the mark goes when the field is corrected");
  await pressed(p,"[data-reception-save-send]");assert.equal(s.names()[0],"record");await p.close();
 }
});
test("R5: an empty consent is asked about once, in words; the same press again saves without it",async()=>{
 const s=hospital(),p=await page(s);await fill(p,{consent:""});await pressed(p,"[data-reception-save-send]");
 assert.deepEqual(s.names(),[],"nothing is saved before the question was seen");
 assert.match(q(p,"[data-reception-consent-ask]")?.textContent??"",/Consent is not chosen\. Ask the patient/);assert.equal(dom.window.document.activeElement?.id,"rx-reg-cs");
 assert.equal(q(p,"#rx-reg-cs").getAttribute("aria-invalid"),null,"it is a question, not a fault: care is not held");
 await pressed(p,"[data-reception-save-send]");
 assert.deepEqual(s.names(),["record","arrival","identify"],"saved without a consent record");assert.equal(q(p,"[data-reception-consent-ask]"),null);
});
test("R5: a chosen consent is never asked about, and an emergency is not held by the question",async()=>{
 const s=hospital(),p=await page(s);await fill(p,{consent:"given"});await pressed(p,"[data-reception-save-send]");
 assert.deepEqual(s.names(),["record","arrival","identify","consent"]);await p.close();
 const e=hospital(),x=await page(e);await fill(x,{consent:""});await change(q(x,"[data-reception-visit-type]"),"EMERGENCY");await pressed(x,"[data-reception-save-send]");
 assert.deepEqual(e.names().slice(0,3),["record","arrival","identify"],"one press for an emergency");
});
test("R6: everything that is wrong is said at once, each field is marked, and the page moves to the first",async()=>{
 const s=hospital(),p=await page(s,{points:TWO});
 await change(q(p,"#rx-reg-dob"),"31/02/1990");await change(q(p,"#rx-reg-ph"),"abc12");await pressed(p,"[data-reception-save-send]");
 assert.deepEqual(s.names(),[]);
 const said=[...p.host.querySelectorAll("[data-reception-register-wrong] p")].map(e=>e.textContent);
 assert.equal(said.length,6,said.join(" | "));
 for(const want of [/at least one name/,/day\/month\/year/,/Choose the sex/,/phone number in digits/,/document/i,/service/i])assert.ok(said.some(x=>want.test(x)),String(want)+" in "+said.join(" | "));
 // 28 Dec 2026: the service of the visit is a field like the others: marked, with its words under it (it was only said in the box).
 assert.deepEqual(invalid(p).sort(),["rx-reg-dob","rx-reg-fn","rx-reg-idt","rx-reg-ph","rx-reg-sex","rx-visit-point"]);
 // Each message stands under its own field, which is described by it; one line at the top counts them.
 for(const [id,want] of [["rx-reg-fn",/at least one name/],["rx-reg-sex",/Choose the sex/],["rx-reg-idt",/document/i],["rx-visit-point",/service/i]]){
  const box=q(p,"#"+id),under=box.closest("label")?.querySelector("[data-reception-field-error]");
  assert.match(under?.textContent??"",want,id);assert.ok((box.getAttribute("aria-describedby")??"").split(" ").includes(under.id),id+" is described by its message");
 }
 assert.match(q(p,"[data-reception-wrong-count]").textContent,/^6 fields need attention$/);
 assert.ok(q(p,"[data-reception-register-wrong]").compareDocumentPosition(q(p,"#rx-reg-fn"))&4,"the line stands above the first field");
 assert.equal(dom.window.document.activeElement?.id,"rx-reg-fn","the first wrong field of the form");
 assert.equal(q(p,"[data-reception-register-wrong]").getAttribute("role"),"alert");
});
test("R8: the date box when the date is known, the age box when it is estimated, neither when the birth is not known",async()=>{
 const p=await page(hospital());
 assert.ok(q(p,"#rx-reg-dob"));assert.equal(q(p,"#rx-reg-age"),null);
 await change(q(p,"#rx-reg-bk"),"ESTIMATED_AGE");assert.equal(q(p,"#rx-reg-dob"),null);assert.ok(q(p,"#rx-reg-age"));
 await change(q(p,"#rx-reg-bk"),"UNKNOWN");assert.equal(q(p,"#rx-reg-dob"),null);assert.equal(q(p,"#rx-reg-age"),null);
});
test("R8: a patient known by age only is still saved",async()=>{
 const s=hospital(),p=await page(s);await fill(p);await change(q(p,"#rx-reg-bk"),"ESTIMATED_AGE");await pressed(p,"[data-reception-save-send]");
 assert.deepEqual(s.names(),[]);assert.deepEqual(invalid(p),["rx-reg-age"]);
 await change(q(p,"#rx-reg-age"),"40");await pressed(p,"[data-reception-save-send]");
 const sent=s.calls.find(c=>c.name==="record").body;assert.equal(sent.estimatedAgeYears,40);assert.equal(sent.dateOfBirth,null);assert.equal(sent.birthInformation,"ESTIMATED_AGE");
});
test("R3: a visit just sent to the cashier is neither Waiting with Call nor At cashier before billing has answered",async()=>{
 // The service has made the arrival and linked it, and its read carries no payment answer yet (billing opens the account a moment later).
 const s=hospital(),p=await page(s,{view:"arrivals",params:{walkin:"1",patient:NEW}});
 await change(q(p,"[data-reception-visit-reason]"),"Cough");await pressed(p,"[data-reception-send-queue]");
 assert.deepEqual(s.names(),["arrival","identify"]);await p.close();
 const list=await page(s,{view:"arrivals"});
 assert.match(q(list,"[data-reception-pay-unknown]")?.textContent??"",/Checking payment/);
 assert.equal(q(list,"[data-reception-queue=CALL]"),null,"no Call button while the payment is unknown");
 assert.doesNotMatch(q(list,"[data-reception-list=arrivals] tbody").textContent,/Waiting|At cashier/);
 assert.match(q(list,"[data-reception-list=arrivals] [data-reception-cashier-state]")?.textContent??"",/Refresh payment/);await list.close();
 // The same visit is not in Today's queue either.
 const queue=await page(s,{view:"queue"});assert.equal(q(queue,"[data-reception-queue-number]"),null);await queue.close();
 // Billing has answered: the row says so at once.
 Object.assign(s.arrivals.get(A),{paymentState:"AWAITING_PAYMENT",admission:"AWAITING_PAYMENT"});
 const paid=await page(s,{view:"arrivals"});
 assert.equal(q(paid,"[data-reception-pay-unknown]"),null);assert.match(q(paid,"[data-reception-list=arrivals] tbody").textContent,/At cashier/);
});
test("R3: an arrival this desk did not just send is shown as the read says",async()=>{
 const OTHER="bf2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",s=hospital();s.arrivals.set(OTHER,{arrivalId:OTHER,pointId:GENERAL,pointNameEn:"General consultation",pointNameFr:"Consultation générale",queueNumber:4,state:"REGISTERED",revision:2,patientId:NEW,declaredName:"Other Person",answers:[],channel:"GATE",admission:"AWAITING_TRIAGE",queueState:null,paymentIntent:"SEND_TO_CASHIER",recordedAt:new Date().toISOString()});
 const list=await page(s,{view:"arrivals"});
 assert.equal(q(list,"[data-reception-pay-unknown]"),null);assert.match(q(list,"[data-reception-list=arrivals] tbody").textContent,/Waiting/);
});

/* ---------------- what the source must say ---------------- */
test("R3: every page that sends a visit remembers it, and both lists read again while a payment is unknown",()=>{
 assert.match(pages,/import \{sendVisit as sendVisitJob,type VisitJob\} from "\.\/visit-job";/);
 const send=part(pages,"async function sendVisit(");
 assert.match(send,/r\.ok&&!r\.had&&r\.to===undefined&&job\.pay==="SEND_TO_CASHIER"&&job\.arrival/,"only a visit whose way the service could not say yet");
 assert.equal((pages.match(/await sendVisitJob\(/g)??[]).length,1,"no page sends a visit past the wrapper");
 assert.match(part(pages,"function ArrivalsPage("),/usePayWatch\(list,ctx\.read\)/);assert.match(part(pages,"function QueuePage("),/usePayWatch\(all,ctx\.read\)/);
 assert.match(part(pages,"function usePayWatch("),/setInterval\(\(\)=>\{tick\(n=>n\+1\);void read\(\);\},3000\)/);
 assert.match(pages,/payCheck:"Checking payment…"/);assert.match(pages,/payCheck:"Vérification du paiement…"/);
});
test("R14: the home desk shows the payment state in words and a button that only reads it again",()=>{
 const state=part(desk,"function CashierConfirmed(");
 assert.doesNotMatch(state,/button-primary/,"no main button on an unpaid patient");assert.doesNotMatch(state,/\{t\.cashierConfirmed\}/,"no button named Cashier confirmed");assert.doesNotMatch(state,/disabled title=/);
 assert.match(state,/<Pill tone="warn">\{words\}<\/Pill>/);assert.match(state,/className="button-secondary"[^\n]*?data-reception-action="refresh-payment"><RefreshCw aria-hidden="true"\/><span>\{t\.refreshPay\}<\/span>/);
 assert.match(state,/if\(state&&CLEARED_PAY\.has\(state\)\)return <Pill tone="ok">/,"a cleared ticket still says so");
 assert.doesNotMatch(state,/fetch\(|postDeskAction|method:/,"reception writes nothing about a payment");
 assert.match(desk,/onRefresh=\{async\(\)=>\{await Promise\.all\(\[queueRead\.read\(\),read\(\)\]\);/,"the button reads the queue and the day again");
 assert.match(desk,/refreshPay:"Refresh payment",payRead:"Payment state of \{n\} read again"/);assert.match(desk,/refreshPay:"Actualiser le paiement",payRead:"État du paiement de \{n\} relu"/);
});
test("R9: with a record open the list drops the columns its panel shows",()=>{
 const page=part(pages,"function PatientsPage(");
 assert.match(page,/IN_PANEL=\[t\.phone,t\.healthId,t\.state\]/);assert.match(page,/listCols=recordOpen\?cols\.filter\(c=>!IN_PANEL\.includes\(c\.t\)\):cols/);assert.match(page,/<List rows=\{rows\} cols=\{listCols\}/);
 const panel=part(pages,"function PatientPanel(");
 for(const shown of [/\[t\.phone,p\.phone\|\|t\.none\]/,/t\.healthIdOhn/,/STATUS_WORD\(t,status\)/])assert.match(panel,shown,"the panel shows what the list drops");
});
test("R15: a new appointment marks its needed fields, names every missing one at once, and takes no reason",()=>{
 const form=part(flows,"export function BookForm(");
 assert.doesNotMatch(form,/\["aw",t\.reason\]/,"the reason is not needed");
 assert.match(form,/\.filter\(\(\[k\]\)=>!f\[k as keyof typeof f\]\.trim\(\)\)\.map\(x=>x\[1\]\)/);assert.match(form,/setError\(t\.need\+miss\.join\(", "\)\)/);
 for(const id of ["rx-book-service","rx-book-date","rx-book-time"])assert.match(form,new RegExp('id="'+id+'"[^>]* need '),id+" is marked");
 assert.doesNotMatch(form,/id="rx-book-reason"[^>]* need /);assert.match(form,/\.\.\.\(why\?\{reason:why\}:\{\}\)/,"a reason that is written is still sent");
 assert.match(form,/if\(f\.an&&!proof\.proof\)\{setError\(t\.need\+t\.proof\);return;\}/,"the identity proof stays required");
 const needed=part(flows,"const Needed=");assert.match(needed,/<span aria-hidden="true" data-reception-needed=""> \*<\/span>/,"the star is not part of the field's name");
 assert.match(part(flows,"function Sel("),/aria-label=\{label\} aria-required=\{need\|\|undefined\}/);
 assert.match(part(flows,"function Error("),/replace\(\/\\s\*\\\*\\s\*\$\/,""\)/,"a marked label still names its field in the refusal");
});
test("R16: what the identity check needs stands on a line of its own",()=>{
 const proof=part(flows,"function ProofFields(");
 assert.match(proof,/\{kind&&<div className="w cx-fields" data-reception-proof-more=\{kind\}>/);
 const more=proof.slice(proof.indexOf("data-reception-proof-more"));
 for(const k of ["DEMOGRAPHICS","DOCUMENT","MRN","GUARDIAN"])assert.match(more,new RegExp('kind==="'+k+'"&&'),k+" inside the line");
 assert.doesNotMatch(proof.slice(0,proof.indexOf("data-reception-proof-more")),/kind==="(?:DEMOGRAPHICS|DOCUMENT|MRN|GUARDIAN)"&&</,"no extra box between the grid's own cells");
});
test("R4: the walk-in and the correction of a record check the phone too",()=>{
 assert.match(part(pages,"function WalkInForm("),/if\(phoneProblem\(phone\)\)\{setError\(R_WORD\[lang\]\.badPhone\);return;\}/);
 assert.match(part(flows,"export function CorrectForm("),/if\(f\.cp\.trim\(\)!==phone&&phoneProblem\(f\.cp\)\)\{setError\(t\.badPhone\);return;\}/);
 assert.match(flows,/badPhone:"Write the phone number in digits only/);assert.match(flows,/badPhone:"Écrivez le numéro de téléphone en chiffres seulement/);
});
test("a linked arrival is still found by the name typed at the gate, and its row carries the step for the browser check",async()=>{
 // tests/e2e_reception_arrivals_browser.cjs searches the list by the walk-in's typed name after the record was linked, then reads [data-reception-stage].
 const L="cf2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",s=hospital();s.arrivals.set(L,{arrivalId:L,pointId:GENERAL,pointNameEn:"General consultation",pointNameFr:"Consultation générale",queueNumber:7,state:"REGISTERED",revision:2,patientId:NEW,declaredName:"Gate Name",answers:[],channel:"GATE",admission:"AWAITING_TRIAGE",queueState:null,recordedAt:new Date().toISOString()});
 const list=await page(s,{view:"arrivals"});for(let i=0;i<5;i++)await settle();
 const row=()=>q(list,"[data-reception-list=arrivals] tbody tr[data-row='"+L+"']");
 assert.match(row().textContent,/KNOWN PERSON/,"the row shows the name of the record");assert.doesNotMatch(row().textContent,/Gate Name/);
 await change(q(list,"[data-reception-list=arrivals] .cx-search input"),"gate name");assert.ok(row(),"found by the typed name");
 await change(q(list,"[data-reception-list=arrivals] .cx-search input"),"known person");assert.ok(row(),"and by the name of the record");
 await change(q(list,"[data-reception-list=arrivals] .cx-search input"),"nobody here");assert.equal(row(),null);
 await change(q(list,"[data-reception-list=arrivals] .cx-search input"),"");
 assert.equal(q(list,"tr[data-row='"+L+"'] [data-reception-stage]").textContent.trim(),"Waiting");assert.equal(q(list,"tr[data-row='"+L+"'] [data-reception-stage]").getAttribute("data-reception-stage"),"waiting");
 assert.equal(q(list,"[data-reception-stage-gone-in]"),null);
 assert.match(part(pages,"function QueuePage("),/search=\{a=>\[ticketNo\(a\.queueNumber\),a\.declaredName,saidName\(a\),/);
});
