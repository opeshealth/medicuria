// Reception on the first day of a new hospital, 28 December 2026: nothing set up yet and services slow the first time.
import test from "node:test";
import assert from "node:assert/strict";
import {load,mount,settle,serve,h} from "./one_press_harness.mjs";
const office="apps/web/components/dashboards/office/";
const wait=async(ms=0)=>{if(ms)await new Promise(r=>setTimeout(r,ms));for(let i=0;i<4;i++)await settle();};
const ctxOf=(lang,more={})=>({lang,day:{kind:"ready",day:{arrivals:[],canIdentify:true,canRegister:true,points:[]}},read:async()=>{},points:{kind:"ready",points:[],canManage:true},
 why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,href:()=>undefined,appts:{phase:"loading",rows:[],left:null},params:new URLSearchParams(),go:()=>{},charts:null,...more});
test("a read without an answer is asked once more; a change is sent once only; a refusal is not asked again",async()=>{
 const {call,getJson}=load(office+"reception-kit.tsx");let n=0;
 serve(()=>++n===1?{status:503,body:{code:"slow"}}:{body:{arrivals:[]}});
 assert.equal((await call("")).ok,true);assert.equal(n,2);
 n=0;assert.equal((await getJson("/api/x")).ok,true);assert.equal(n,2);
 n=0;serve(()=>{n++;return {status:503,body:{code:"slow"}};});
 assert.equal((await call("",{name:"A"})).ok,false);assert.equal(n,1);
 n=0;serve(()=>{n++;return {status:403,body:{code:"permission_denied"}};});
 assert.equal((await call("")).status,403);assert.equal(n,1);
});
for(const [lang,may,no] of [["en",/Create or open a check-in point/,/Ask the administrator/],["fr",/Créer ou ouvrir un point d’enregistrement/,/Demandez à l’administrateur/]])
test("registration without a check-in point says what is missing and who creates it ("+lang+")",async()=>{
 serve(url=>url.includes("attribute")?{body:{items:[]}}:null);
 const {ReceptionPage}=load(office+"ReceptionPages.tsx");
 const p=await mount(h(ReceptionPage,{page:"register",ctx:ctxOf(lang)}));await wait();
 const note=()=>p.host.querySelector("[data-reception-no-point]");
 assert.match(note()?.textContent??p.host.textContent,may);assert.equal(note().querySelector("a").getAttribute("href"),"/workforce?desk=points");await p.close();
 const q=await mount(h(ReceptionPage,{page:"register",ctx:ctxOf(lang,{points:{kind:"denied"}})}));await wait();
 assert.match(q.host.querySelector("[data-reception-no-point]").textContent,no);assert.equal(q.host.querySelector("[data-reception-no-point] a"),null);
});
test("a booking without any appointment service says so; a list that was not read is not called empty",async()=>{
 const {BookForm,workflowText}=load(office+"ReceptionWorkflows.tsx");
 const open=async()=>{const p=await mount(h(BookForm,{lang:"fr",t:workflowText("fr"),timeZone:"Africa/Douala",onDone(){}}));await wait(900);const x=p.host.querySelector("[data-reception-no-service]")?.dataset.receptionNoService;await p.close();return x;};
 serve(url=>url.includes("/resources/page")?{body:{items:[]}}:null);assert.equal(await open(),"none");
 serve(url=>url.includes("/resources/page")?{status:503,body:{error:"scheduling_unavailable"}}:null);assert.equal(await open(),"unread");
 serve(url=>url.includes("/resources/page")?{body:{items:[{id:"2f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",resource_type:"CLINIC",status:"ACTIVE",name_en:"Clinic",name_fr:"Consultation"}]}}:null);assert.equal(await open(),undefined);
});
test("arrivals that could not be read are not called a lost connection while the network works",async()=>{
 const {ReceptionPage}=load(office+"ReceptionPages.tsx");serve(()=>null);
 const p=await mount(h(ReceptionPage,{page:"identify",ctx:ctxOf("en",{day:{kind:"failed"}})}));await wait();
 const card=p.host.querySelector("[data-reception-day-state=failed]").textContent;
 assert.match(card,/could not be read/);assert.doesNotMatch(card,/No connection|paper/);
});
test("the state of the payment is in French on a French page",()=>{
 const {payWords,CLEARED_PAY}=load(office+"ReceptionPages.tsx");
 assert.equal(payWords("AWAITING_PAYMENT","fr"),"À la caisse");assert.ok(CLEARED_PAY.has("PAYMENT_NOT_REQUIRED"));
});
// Launch test R9, 28 December 2026: beside an open patient record the State column was cut off.
test("beside an open panel the list marks the columns that panel already shows; without a panel nothing is marked",async()=>{
 const {List}=load(office+"reception-kit.tsx");
 const cols=[{t:"Patient",f:r=>r.name},{t:"Phone",f:r=>r.phone,inPanel:true},{t:"State",f:()=>"Verified"}];
 const props={rows:[{id:"a",name:"Test One",phone:"600"}],cols,rowKey:r=>r.id,search:r=>r.name,lang:"en",panel:()=>h("p",null,"600")};
 for(const [sel,marked] of [[null,0],["a",2]]){
  const m=await mount(h(List,{...props,sel,onSel:()=>{}}));
  assert.equal(m.host.querySelectorAll("[data-in-panel]").length,marked);
 }
 const {readFileSync}=await import("node:fs");
 assert.match(readFileSync(office+"reception-overrides.css","utf8"),/@media\(min-width:1101px\)\{\s*\.dw-4 \.cx-split\.two \[data-in-panel\]\{display:none\}/);
});
