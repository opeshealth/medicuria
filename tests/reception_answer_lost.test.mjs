// Reception after a lost answer, 27 December 2026: the page never says "Not recorded", and the second press is the same registration, booking or move.
import test from "node:test";
import assert from "node:assert/strict";
import {load,mount,settle,press,change,serve,h} from "./one_press_harness.mjs";
const P="1f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",ROOM="2f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",SLOT="3f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",PROOF="4f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",APPT="5f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
const DAY=new Date(Date.now()+5*86400000).toISOString().slice(0,10),AT=DAY+"T09:00:00Z";   // 10:00 in Douala
const wait=async()=>{for(let i=0;i<8;i++)await settle();};
/** Scheduling: the first command is done, but its answer is lost. A slot that is taken is no longer free. */
const scheduling=()=>{
 const s={sent:[],taken:false,proofs:0};
 s.answer=(url,init)=>{
  const body=init?.body?JSON.parse(init.body):null,key=new Headers(init?.headers).get("idempotency-key");
  if(url.includes("/resources/page"))return {body:{items:[{id:ROOM,resource_type:"CLINIC",status:"ACTIVE",name_en:"Clinic",name_fr:"Consultation"}]}};
  if(url.includes("/availability"))return {body:{slots:s.taken?[]:[{slotId:SLOT,startsAt:AT}]}};
  if(url.includes("identity-proof-settings"))return {body:{evidenceKinds:"DOCUMENT",documentTypes:"PASSPORT|Passport|Passeport"}};
  if(url.includes("/identity-proof/"))return {body:{token:"t"}};
  if(url.endsWith("/patient-proofs"))return {body:{proofId:PROOF.slice(0,-1)+(++s.proofs),patientRef:P}};
  if(body&&/\/scheduling\/proxy\/appointments(\/|$)/.test(url)){s.sent.push({key,body});s.taken=true;return s.sent.length===1?{status:503,body:{error:"scheduling_unavailable"}}:{status:201,body:{id:APPT,status:"REQUESTED",version:1}};}
  return null;};
 return s;};
const forms=()=>load("apps/web/components/dashboards/office/ReceptionWorkflows.tsx");
const pick=async(p,value)=>{const e=[...p.host.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value===value));assert.ok(e,"a list offers "+value);await change(e,value);await wait();};
const twice=async(p,s,data)=>{
 const run=()=>p.host.querySelector("[data-reception-run]");
 await press(run());await wait();assert.equal(s.sent.length,1,p.host.textContent);assert.match(p.host.textContent,/Not confirmed\. Try again/);assert.doesNotMatch(p.host.textContent,/Not recorded\./);
 await press(run());await wait();assert.equal(s.sent.length,2,data+": the second press is sent, not stopped by the time it took itself: "+p.host.textContent);
 assert.deepEqual(s.sent[1],s.sent[0],data+": the very same command");};
test("a booking whose answer was lost: the second press repeats it, with the same proof and time",async()=>{
 const s=scheduling();serve(s.answer);const {BookForm,workflowText}=forms();let saved=null;
 const p=await mount(h(BookForm,{lang:"en",t:workflowText("en"),timeZone:"Africa/Douala",patient:P,onDone:x=>{saved=x;}}));await wait();
 await pick(p,"0");const doc=[...p.host.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value==="PASSPORT"));await change(doc,"PASSPORT");
 const day=p.host.querySelector("#rx-book-date");await change(day,DAY.split("-").reverse().join("/"));await wait();await pick(p,"10:00");
 await change(p.host.querySelector("#rx-book-reason"),"Control visit");
 await twice(p,s,"booking");assert.equal(s.proofs,1,"one proof");assert.equal(saved,true);
});
test("a move whose answer was lost: the second press repeats it",async()=>{
 const s=scheduling();serve(s.answer);const {MoveForm,workflowText}=forms();let saved=null;
 const p=await mount(h(MoveForm,{r:{id:APPT,status:"CONFIRMED",version:3,starts_at:AT,resource_id:ROOM},name:"A",t:workflowText("en"),timeZone:"Africa/Douala",onDone:x=>{saved=x;}}));await wait();
 await pick(p,"10:00");await pick(p,"PATIENT_REQUEST");await twice(p,s,"move");assert.equal(saved,true);
});
for(const [lang,yes,no] of [["en",/We do not know yet whether it was saved/,/Not recorded|Not saved/],["fr",/Nous ne savons pas encore si c’est enregistré/,/Non enregistré/]])
test("a registration whose answer was lost is not called unrecorded ("+lang+")",async()=>{
 const sent=[];serve((url,init)=>{
  if(url.endsWith("/registry/proxy/search"))return {body:{items:[]}};
  if(url.endsWith("/registry/proxy/register")){sent.push(JSON.parse(init.body));return {status:503,body:{error:"registry_unavailable"}};}
  if(url.includes("attribute"))return {body:{items:[]}};return null;});
 const {ReceptionPage}=load("apps/web/components/dashboards/office/ReceptionPages.tsx");
 const ctx={lang,day:{kind:"ready",day:{arrivals:[],canIdentify:true,canRegister:true,points:[]}},read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,href:()=>undefined,appts:{phase:"loading",rows:[],left:null},go(){},charts:{},params:{get:()=>null}};
 const p=await mount(h(ReceptionPage,{page:"register",ctx}));await settle();
 for(const [q,v] of [["#rx-reg-fn","Person"],["#rx-reg-gn","New"],["#rx-reg-dob","01/02/1990"]])await change(p.host.querySelector(q),v);
 await change([...p.host.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value==="female")),"female");await change(p.host.querySelector("[data-reception-id-type]"),"NONE");
 const save=()=>p.host.querySelector("[data-reception-save-patient]");
 await press(save());await wait();
 // Launch test R5: an empty consent is asked about once; the same press again saves without it.
 assert.ok(p.host.querySelector("[data-reception-consent-ask]"));await press(save());await wait();const said=[...p.host.querySelectorAll("p[role=alert]")].map(e=>e.textContent).join(" ");
 assert.match(said,yes);assert.doesNotMatch(said,no);await press(save());await wait();
 assert.equal(sent.length,2);assert.equal(sent[0].commandId,sent[1].commandId);
});
test("a lost move, then an ended session: the press after signing in is still the first command; other choices make a new one",async()=>{
 const answers=[{status:503,body:{error:"scheduling_unavailable"}},{status:401,body:{error:"identity_denied"}},{status:503,body:{error:"scheduling_unavailable"}},{status:201,body:{id:APPT}}];
 const s=scheduling(),base=s.answer,sent=[];serve((url,init)=>{
  if(init?.body&&url.includes("/reschedule")){sent.push({key:new Headers(init.headers).get("idempotency-key"),body:JSON.parse(init.body)});return answers[sent.length-1];}
  return base(url,init);});
 const {MoveForm,workflowText}=forms();
 const p=await mount(h(MoveForm,{r:{id:APPT,status:"CONFIRMED",version:3,starts_at:AT,resource_id:ROOM},name:"A",t:workflowText("en"),timeZone:"Africa/Douala",onDone(){}}));await wait();
 const run=async()=>{await press(p.host.querySelector("[data-reception-run]"));await wait();};
 await pick(p,"10:00");await pick(p,"PATIENT_REQUEST");await run();await run();await run();
 assert.equal(sent.length,3,p.host.textContent);assert.deepEqual(sent[1],sent[0]);assert.deepEqual(sent[2],sent[0],"the same command after signing in");
 await pick(p,"CLINICIAN_UNAVAILABLE");await run();
 assert.equal(sent[3].body.reasonCode,"CLINICIAN_UNAVAILABLE");assert.notEqual(sent[3].key,sent[0].key,"a changed form is a new command");
});
test("an arrival: lost, not set up and offline are told apart",async()=>{
 const {call}=load("apps/web/components/dashboards/office/reception-kit.tsx");let n=0;
 const said=async code=>{serve(()=>{n++;return {status:503,body:{code}};});return (await call("",{a:1})).error;};
 assert.equal(await said("arrivals_unavailable"),"triage_answer_lost");assert.equal(await said("cell_not_integrated"),"cell_not_integrated","nothing was sent on");
 Object.defineProperty(navigator,"onLine",{value:false,configurable:true});
 try{assert.equal(await said("arrivals_unavailable"),"offline");assert.equal(n,2,"nothing is sent without a network");}finally{delete navigator.onLine;}
});
