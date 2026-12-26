// Reception and patient records, 24 December 2026: what a person at the desk or in the records office must be able to finish. The day's appointments are
// all read, a corrected phone is the one shown, a wrong link can be taken back, a merge names both patients, and a list that is cut says so.
import test,{afterEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce"});
for(const k of ["window","document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLDialogElement"])globalThis[k]=dom.window[k]??dom.window;
globalThis.FormData=dom.window.FormData;globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.Element.prototype.scrollTo=function(){};
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){},refresh(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>h("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
const id=(kind,n)=>`${String(n).repeat(8)}-0000-4000-8000-00000000000${kind}`;
const A={patient:id(1,1),stay:id(2,1)},B={patient:id(1,2),stay:id(2,2)};
/** The service: `held` answers wait until they are let go, so the order of the answers is chosen by the test. */
let answer=()=>null;const held=[];
globalThis.fetch=async(url,init)=>{
 const r=answer(String(url),init);const reply=()=>new Response(JSON.stringify(r?.body??{error:"not_found"}),{status:r?.status??(r?200:404),headers:{"content-type":"application/json"}});
 if(r?.hold)return new Promise(done=>held.push(()=>done(reply())));
 return reply();
};
const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,20));});
const letGo=async()=>{await act(async()=>{held.splice(0).forEach(f=>f());});await settle();};
/** Every page is closed after its test, also after a failed one: an open page keeps its timers running. */
const openPages=new Set();
afterEach(async()=>{for(const p of [...openPages])await p.close();});
async function mount(node){
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>page.render(node));await settle();
 const it={host,show:async n=>{await act(async()=>page.render(n));await settle();},close:async()=>{if(!openPages.delete(it))return;await act(async()=>page.unmount());host.remove();}};
 openPages.add(it);return it;
}
const press=async el=>{assert.ok(el,"the button is there");await act(async()=>el.click());await settle();};
const button=(host,words)=>[...host.querySelectorAll("button")].find(b=>words.test(b.textContent));
const change=async(el,value)=>{assert.ok(el,"the field is there");const proto=el.tagName==="SELECT"?dom.window.HTMLSelectElement.prototype:el.tagName==="TEXTAREA"?dom.window.HTMLTextAreaElement.prototype:dom.window.HTMLInputElement.prototype;
 await act(async()=>{Object.getOwnPropertyDescriptor(proto,"value").set.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));});await settle();};
const web="apps/web/",OFFICE=web+"components/dashboards/office/";
const read=f=>readFileSync(path.join(root,f),"utf8");
const ZONE="Africa/Douala";
const ctx=(over={})=>({lang:"en",day:{kind:"loading"},read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:ZONE,can:()=>true,href:()=>undefined,
 appts:{phase:"loading",rows:[],left:null},go(){},charts:{},...over,params:{get:k=>over.params?.[k]??null}});
const people={[A.patient]:{patientId:A.patient,patientNumber:"SPH-0000001",legalName:"KEPT PERSON",dateOfBirth:"1990-02-01",administrativeSex:"female",identityStatus:"VERIFIED",revision:3,language:"fr"},
 [B.patient]:{patientId:B.patient,patientNumber:"SPH-0000002",legalName:"CLOSED PERSON",dateOfBirth:null,estimatedAgeYears:40,administrativeSex:"male",identityStatus:"PROVISIONAL",revision:1,language:"fr"}};
/** The registry's reads of who a patient is: one by one and as a list. */
const who=url=>{const one=/registry\/proxy\/read\/([0-9a-f-]{36})/.exec(url);if(one)return {body:people[one[1]]};
 const many=/registry\/proxy\/names\?ids=(.+)$/.exec(url);return many?{body:{items:decodeURIComponent(many[1]).split(",").map(i=>people[i]).filter(Boolean)}}:null;};

test("a list is read page after page; it stops at its bound and says that more follow",async()=>{
 const {readPages,byDueDay}=load(web+"lib/scheduling/pages.ts");
 const data={"":{items:[{id:1}],nextCursor:"b"},b:{items:[{id:2}],nextCursor:"c"},c:{items:[{id:3}]}};
 const page=async after=>({ok:true,data:data[after??""]});
 assert.deepEqual(await readPages(page,5),{ok:true,rows:[{id:1},{id:2},{id:3}],more:false});
 assert.deepEqual(await readPages(page,2),{ok:true,rows:[{id:1},{id:2}],more:true});
 assert.deepEqual(await readPages(async()=>({ok:true,data:{items:[{id:1}],nextCursor:"same"}}),9),{ok:true,rows:[{id:1}],more:true},"a cursor that does not move on ends the reading");
 assert.deepEqual(await readPages(async after=>after?{ok:false,status:503}:{ok:true,data:data[""]},5),{ok:false,status:503},"half a list is never given as the whole");
 // Follow-ups have no cursor: the next read starts on the last day read, and nobody is listed twice.
 const all=[["a","2026-12-01"],["b","2026-12-02"],["c","2026-12-02"],["d","2026-12-03"]].map(([followUpId,dueOn])=>({followUpId,dueOn}));
 const asked=[],due=async from=>{asked.push(from);return {ok:true,data:all.filter(x=>x.dueOn>=from).slice(0,3)};};
 const got=await byDueDay(due,"2026-11-01",3);
 assert.deepEqual(got.rows.map(x=>x.followUpId),["a","b","c","d"]);assert.deepEqual(asked,["2026-11-01","2026-12-02","2026-12-03"]);assert.equal(got.more,false);
 const stuck=await byDueDay(async()=>({ok:true,data:all.slice(1,3)}),"2026-12-02",2);assert.equal(stuck.more,true,"a day fuller than one read is said to be cut");
});
test("the scheduling proxy lets appointments and clinic slots be read by date, and nothing else",()=>{
 const {scopedQuery}=load(web+"lib/scheduling/proxy-policy.ts"),q=s=>new URLSearchParams(s),win="from=2026-12-24T00:00:00Z&to=2026-12-25T00:00:00Z&limit=100";
 for(const t of ["appointments","slots"])assert.ok(scopedQuery(t+"/page",q(win)),t);
 assert.equal(scopedQuery("waitlist/page",q(win)),null);
 for(const bad of ["from=2026-12-24T00:00:00Z","to=2026-12-24T00:00:00Z","from=2026-12-25T00:00:00Z&to=2026-12-24T00:00:00Z","from=2026-01-01T00:00:00Z&to=2026-12-24T00:00:00Z"])assert.equal(scopedQuery("appointments/page",q(bad)),null,bad);
});
test("the calendar shows today's appointment that was booked long ago, and says when older bookings follow",async()=>{
 const soon=new Date(),row=(i,patient)=>({id:i,status:"CONFIRMED",version:1,starts_at:soon.toISOString(),ends_at:soon.toISOString(),patient_ref:patient,resource_code:"GENERAL_MEDICINE"});
 const urls=[];
 answer=url=>{urls.push(url);const w=who(url);if(w)return w;
  if(url.includes("appointments/page"))return url.includes("from=")?{body:{items:[row(id(5,1),B.patient)],total:1}}:{body:{items:[{...row(id(5,2),A.patient),starts_at:"2027-06-01T08:00:00Z"}],nextCursor:"next-page-cursor-000000"}};
  return {body:{items:[]}};};
 const {ReceptionPage}=load(OFFICE+"ReceptionPages.tsx");
 const p=await mount(h(ReceptionPage,{page:"appointments",ctx:ctx()}));await settle();await settle();
 assert.match(p.host.textContent,/CLOSED PERSON/,"the patient of today is listed although the newest bookings do not hold the appointment");
 assert.match(p.host.textContent,/KEPT PERSON/,"the newest bookings stay listed");
 assert.ok(p.host.querySelector("[data-appointments-more]"),"more can be read");
 await p.close();
});
test("today's appointments stand first; the days that have passed come under them",async()=>{
 const day=86400000,at=ms=>new Date(Date.now()+ms).toISOString(),row=(i,patient,ms)=>({id:i,status:"CONFIRMED",version:1,starts_at:at(ms),ends_at:at(ms),patient_ref:patient,resource_code:"GENERAL_MEDICINE"});
 answer=url=>{const w=who(url);if(w)return w;
  if(url.includes("appointments/page"))return {body:{items:[row(id(5,1),A.patient,-3*day),row(id(5,2),B.patient,0)],total:2}};
  return {body:{items:[]}};};
 const {ReceptionPage}=load(OFFICE+"ReceptionPages.tsx");
 const p=await mount(h(ReceptionPage,{page:"appointments",ctx:ctx()}));await settle();await settle();
 const text=p.host.textContent;
 assert.ok(text.indexOf("CLOSED PERSON")>=0&&text.indexOf("CLOSED PERSON")<text.indexOf("KEPT PERSON"),"the patient of today is above the one of three days ago");
 await p.close();
});
test("a new task: the kind is named in words, and a normal task for today stands chosen",async()=>{
 answer=url=>{const w=who(url);if(w)return w;
  if(url.includes("/policies"))return {body:{policies:[{policyId:id(8,1),categorySystem:"x",categoryCode:"WOUND_CARE",sourceRef:"SYNTHETIC demo value",status:"ACTIVE"}]}};
  return {body:{items:[],wards:[]}};};
 const {ReceptionPage}=load(OFFICE+"ReceptionPages.tsx");
 const p=await mount(h(ReceptionPage,{page:"tasks",ctx:ctx()}));await settle();
 const add=[...p.host.querySelectorAll("button")].find(b=>/Add task/.test(b.textContent));
 await act(async()=>{add.click();});await settle();await settle();
 const form=p.host.querySelector('[data-reception-card="task-add"]'),values=[...form.querySelectorAll("select")].map(s=>s.value);
 assert.match(form.textContent,/Wound care/);assert.doesNotMatch(form.textContent,/WOUND_CARE|SYNTHETIC/);
 assert.ok(values.includes("today")&&values.includes("ROUTINE"),values.join(","));
 await p.close();
});
test("the free times of the day are offered; a read that failed is never called no free time",async()=>{
 const res=id(6,1);let fail=false;const seen=[];
 answer=url=>{const w=who(url);if(w)return w;
  if(url.includes("resources/page"))return {body:{items:[{id:res,resource_code:"GENERAL_MEDICINE",resource_type:"CLINIC",status:"ACTIVE"}]}};
  if(url.includes("/availability")){seen.push(new URL(url,"https://x").searchParams);return fail?{status:503,body:{error:"scheduling_unavailable"}}:{body:{slots:[{slotId:id(7,1),startsAt:"2027-01-05T08:00:00Z"},{slotId:id(7,2),startsAt:"2027-01-05T08:30:00Z"}]}};}
  return null;};
 const {MoveForm}=load(OFFICE+"ReceptionWorkflows.tsx"),{workflowText}=load(OFFICE+"ReceptionWorkflows.tsx");
 const row={id:id(5,1),status:"CONFIRMED",version:1,resource_id:res,starts_at:"2027-01-05T10:00:00Z"};
 const form=lang=>h(MoveForm,{r:row,name:"KEPT PERSON",t:workflowText(lang),timeZone:ZONE,onDone(){}});
 const p=await mount(form("en"));
 assert.deepEqual([...p.host.querySelectorAll('select[aria-label="New time"] option')].map(o=>o.value),["","09:00","09:30"],"hospital time, not UTC");
 assert.equal(Date.parse(seen[0].get("to"))-Date.parse(seen[0].get("from")),86400000,"one hospital day, so 100 slots are enough");
 await p.close();fail=true;
 for(const [lang,words] of [["en",/free times could not be read/i],["fr",/heures libres n’ont pas pu être lues/i]]){const q=await mount(form(lang));assert.match(q.host.textContent,words);assert.ok(q.host.querySelector("[data-times-retry]"));await q.close();}
});
test("a corrected phone replaces the old one, and the newest number is the one shown",async()=>{
 const {phoneOf,isoOf}=load(OFFICE+"ReceptionPages.tsx"),c=(attributeId,code,value)=>({attributeId,kind:"CONTACT",code,fields:{value},createdAt:""});
 assert.equal(phoneOf([c("1","PHONE","677000001"),c("2","NEXT_OF_KIN_PHONE","Ada · 677999999"),c("3","PHONE","677000002")]),"677000002");
 assert.equal(phoneOf([c("2","NEXT_OF_KIN_PHONE","Ada · 677999999")]),null);
 // Ten past midnight in Douala is still yesterday in UTC: a baby born today can be registered.
 assert.equal(isoOf("25/12/2026","2026-12-25"),"2026-12-25");assert.equal(isoOf("26/12/2026","2026-12-25"),null);
 const sent=[],old=id(8,1);
 answer=(url,init)=>{if(init?.method==="POST"){sent.push([url.split("/proxy/")[1],JSON.parse(init.body)]);return {body:{attributeId:id(8,2)}};}
  if(url.includes("attribute-codes"))return {body:{items:[{codeId:id(9,1),codeKind:"CONTACT_USE",code:"PHONE",labelEn:"Phone",labelFr:"Téléphone",issuerRequired:false,status:"ACTIVE"}]}};
  if(url.includes("attributes/"))return {body:{items:[c(old,"PHONE","677000001"),c(id(8,3),"NEXT_OF_KIN_PHONE","Ada · 677000001")]}};return null;};
 const {CorrectForm,workflowText}=load(OFFICE+"ReceptionWorkflows.tsx");let done=false;
 const p=await mount(h(CorrectForm,{patientId:A.patient,detail:people[A.patient],phone:"677000001",t:workflowText("en"),onDone:s=>{done=s;}}));
 await change(p.host.querySelector('input[type="tel"]'),"677000002");await change([...p.host.querySelectorAll("select")].at(-1),"2");
 await press(p.host.querySelector('input[type="checkbox"]'));await press(p.host.querySelector("[data-reception-run]"));await settle();
 assert.equal(done,true,p.host.textContent);
 assert.deepEqual(sent.map(x=>x[0]),["attributes/"+A.patient,"attribute-retire/"+old],"the new number first, then the old one is ended; the next of kin's is left alone");
 await p.close();
});
test("a patient linked by mistake can be changed before the visit is confirmed",async()=>{
 const arrival={arrivalId:id(3,1),pointId:id(4,1),queueNumber:4,channel:"SELF",identified:false,patientId:null,declaredName:"KEPT PERSON",declaredPhone:null,answers:[],state:"AWAITING_IDENTITY",admission:null,queueState:null,revision:1,recordedAt:new Date().toISOString()};
 answer=(url,init)=>{const w=who(url);if(w)return w;if(url.endsWith("/search"))return {body:{items:[{patientId:B.patient,identityStatus:"PROVISIONAL"}]}};return url.includes("attributes/")?{body:{items:[]}}:null;};
 const {ReceptionPage}=load(OFFICE+"ReceptionPages.tsx");
 const day={kind:"ready",day:{arrivals:[arrival],canIdentify:true,canRegister:true,points:[]}};
 const p=await mount(h(ReceptionPage,{page:"identify",ctx:ctx({day,params:{arrival:arrival.arrivalId}})}));await settle();
 assert.match(p.host.textContent,/40/,"an age is shown when the birth date is not known");
 await press(p.host.querySelector("[data-reception-same]"));assert.ok(p.host.querySelector('[data-reception-card="identify-2"],[data-reception-unlink]'));
 await press(p.host.querySelector("[data-reception-unlink]"));
 assert.ok(p.host.querySelector("[data-reception-same]"),"the choice is open again");
 await p.close();
});
test("a handover note written on several lines is sent as one line, and nothing typed is lost",async()=>{
 const {oneLineNote,ReceptionPage}=load(OFFICE+"ReceptionPages.tsx");
 assert.equal(oneLineNote(" Bed 4 waits \r\n\n  Call the lab\tat 8\n"),"Bed 4 waits; Call the lab at 8");assert.equal(oneLineNote(" \n "),"");
 const full=("x".repeat(9)+"\n").repeat(100);assert.ok(oneLineNote(full).length<=1000);assert.equal(oneLineNote(full).replace(/;/g,"").length,900);
 const sent=[];answer=(url,init)=>{if(init?.method==="POST"){sent.push(JSON.parse(init.body));return {body:{noteId:id(9,9)}};}return url.includes("handover-notes")?{body:{notes:[]}}:null;};
 const p=await mount(h(ReceptionPage,{page:"handover",ctx:ctx()}));await press(p.host.querySelector("[data-reception-handover-add]"));
 const box=p.host.querySelector("[data-reception-handover-note]");assert.equal(box.maxLength,1000);
 await change(box,"Bed 4 waits\nCall the lab");await press(p.host.querySelector("[data-reception-handover-save]"));
 assert.equal(sent[0]?.body,"Bed 4 waits; Call the lab",p.host.textContent);await p.close();
});
test("next of kin typed without a phone is kept, not dropped",()=>{
 const {kinContact}=load(OFFICE+"ReceptionPages.tsx");
 assert.equal(kinContact(" Ada ","sister",""),"Ada (sister)");assert.equal(kinContact("Ada","","677"),"Ada · 677");assert.equal(kinContact("","sister"," 677 "),"sister · 677");assert.equal(kinContact(" "," "," "),"");
});

const register=(screen,answers)=>{answer=answers;const {RecordsScreen}=load(web+"components/records/RecordsScreen.tsx");return mount(h(RecordsScreen,{screen,role:"records"}));};
const merge={requestId:id(5,5),sourcePatientId:B.patient,targetPatientId:A.patient,evidenceRef:"NATIONAL_ID:AB12",requestedAt:"2026-12-24T08:00:00Z",openWork:{QUEUE_TICKET:1}};
test("a merge names both patients and the work still open, and is approved with that seen",async()=>{
 const sent=[];
 const p=await register("merge-approval-and-history",(url,init)=>{if(init?.method==="POST"){sent.push(JSON.parse(init.body));return {body:{}};}const w=who(url);return w??(url.includes("merge-queue")?{body:{merges:[merge],unmerges:[]}}:null);});
 await settle();
 const line=p.host.querySelector("tbody tr").textContent;assert.match(line,/KEPT PERSON/);assert.match(line,/CLOSED PERSON/);
 assert.ok(p.host.querySelector('a[href="/workforce/patients/merge-approval-and-lineage?view=detailed"]'),"undoing a merge can be reached");
 await press(button(p.host.querySelector("tbody"),/Approve/));await settle();
 const box=p.host.querySelector("#box");assert.match(box.textContent,/KEPT PERSON.*01\/02\/1990/s);assert.match(box.textContent,/CLOSED PERSON.*40/s);assert.match(box.textContent,/1 queue ticket/);
 await change(box.querySelector('select[name="reasonCode"]'),"Same person, confirmed by the evidence");await press(box.querySelector('input[name="ok"]'));await press(box.querySelector('button[type="submit"]'));
 assert.equal(sent.length,1,box.textContent);assert.equal(sent[0].openWorkSeen,true);assert.equal(sent[0].approve,true);
 await p.close();
});
test("a merge is not approved while one of the two patients cannot be read",async()=>{
 const p=await register("merge-approval-and-history",url=>url.includes(B.patient)&&url.includes("/read/")?{status:503,body:{error:"unavailable"}}:who(url)??(url.includes("merge-queue")?{body:{merges:[merge],unmerges:[]}}:null));
 await settle();await press(button(p.host.querySelector("tbody"),/Approve/));await settle();
 assert.ok(p.host.querySelector('#box button[type="submit"]').disabled);assert.match(p.host.querySelector("#box").textContent,/could not be read/);
 await p.close();
});
test("proposing a merge: both names, the record to keep is chosen, the document by kind and number",async()=>{
 const sent=[];
 const p=await register("possible-duplicate-patients",(url,init)=>{if(init?.method==="POST"){sent.push(JSON.parse(init.body));return {body:{}};}return who(url)??(url.includes("duplicate-pairs")?{body:{pairs:[{firstPatientId:A.patient,secondPatientId:B.patient,candidateRevision:1,basis:"KEYED_NAME_DOB_MATCH"}]}}:null);});
 await settle();assert.match(p.host.querySelector("tbody tr").textContent,/KEPT PERSON.*CLOSED PERSON/s);
 await press(button(p.host.querySelector("tbody"),/propose/i));await settle();const box=p.host.querySelector("#box");
 assert.equal(box.querySelector('[name="why"]'),null,"a reason that is not kept is not asked");
 await change(box.querySelector('select[name="keep"]'),B.patient);await change(box.querySelector('select[name="kind"]'),"National identity card");await change(box.querySelector('input[name="number"]'),"AB 12");
 await press(box.querySelector('button[type="submit"]'));
 assert.deepEqual([sent[0]?.targetPatientId,sent[0]?.sourcePatientId,sent[0]?.evidenceRef],[B.patient,A.patient,"NATIONAL_ID:AB-12"],box.textContent);
 await p.close();
});
test("a long document list says it is cut and gives more",async()=>{
 const docs=n=>Array.from({length:n},(_,i)=>({itemId:"doc-"+Math.random()+i,title:"Letter",status:"DOCUMENT_SIGNED",itemVersion:1,documentVersion:1}));const offsets=[];
 const p=await register("document-archive-and-print",url=>{const m=/offset=(\d+)/.exec(url);if(!m)return null;offsets.push(+m[1]);return {body:docs(+m[1]<500?100:20)};});
 await settle();assert.match(p.host.textContent,/Only the first 400 are shown/);
 await press(p.host.querySelector("[data-register-more]"));await settle();
 assert.equal(Math.max(...offsets),500);assert.equal(p.host.querySelector("[data-register-more]"),null);
 await p.close();
});
test("a refusal is said in words, in both languages",()=>{
 const {refusal}=load(web+"components/support-clinics/register/http.ts");
 for(const code of ["open_work","invalid_evidence","maker_checker_same_person","stale_merge_basis","already_decided","patient_merged","conflict"])for(const lang of ["en","fr"])assert.doesNotMatch(refusal(code,lang),new RegExp(code),code);
 assert.notEqual(refusal("open_work","en"),refusal("open_work","fr"));
});
test("the reception desk is told when its request to merge was refused, and why",async()=>{
 answer=url=>url.includes("candidates/")?{body:{items:[{patientId:B.patient}]}}:url.includes("lineage/")?{body:{merges:[{requestId:"1",sourcePatientId:B.patient,targetPatientId:A.patient,status:"REJECTED",requestedAt:"2026-12-23T08:00:00Z",decidedAt:"2026-12-23T09:00:00Z",decisionReason:"NOT_SAME_PERSON"}]}}:who(url);
 const {Duplicates,workflowText}=load(OFFICE+"ReceptionWorkflows.tsx");
 for(const [lang,words] of [["en",/refused.*Not the same person/is],["fr",/refusée.*Pas la même personne/is]]){
  const p=await mount(h(Duplicates,{patientId:A.patient,lang,t:workflowText(lang),who:i=>i}));assert.match(p.host.textContent,words);assert.ok(p.host.querySelector("[data-reception-merge]"),"it can be asked again");await p.close();}
});
test("the service orders clinic slots of a date window from the nearest on",()=>{
 const api=read("services/scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingApi.java"),spec=read("contracts/openapi/medicuria-m02-scheduling-v1.yaml");
 assert.match(api,/store\.slotRange\(/);assert.match(spec,/clinic slots starting in \[from,to\)/i);
});
test("booked appointments left without their doctor: one line, only when there are any, and they can be shown alone",async()=>{
 const at=new Date().toISOString(),row=(i,patient)=>({id:i,status:"CONFIRMED",version:1,starts_at:at,ends_at:at,patient_ref:patient,resource_code:"GENERAL_MEDICINE"});let alone=[row(id(5,3),B.patient)];
 answer=url=>who(url)??(url.includes("without-staff")?{body:{items:alone,hasMore:false}}:url.includes("appointments/page")?{body:{items:[row(id(5,2),A.patient)]}}:{body:{items:[]}});
 const {ReceptionPage}=load(OFFICE+"ReceptionPages.tsx"),page=lang=>h(ReceptionPage,{page:"appointments",ctx:ctx({lang})});
 const p=await mount(page("en"));await settle();await settle();
 assert.match(p.host.textContent,/1 booked appointment has no doctor any more/);assert.match(p.host.textContent,/KEPT PERSON/);assert.match(p.host.textContent,/CLOSED PERSON/,"it is in the list although the page read did not hold it");
 await press(button(p.host,/Show only these/));assert.doesNotMatch(p.host.textContent,/KEPT PERSON/);assert.match(p.host.textContent,/CLOSED PERSON/);
 await press(button(p.host,/Show all appointments/));assert.match(p.host.textContent,/KEPT PERSON/);await p.close();
 const f=await mount(page("fr"));await settle();await settle();assert.match(f.host.textContent,/1 rendez-vous n’a plus de médecin/);await f.close();
 alone=[];const q=await mount(page("en"));await settle();await settle();assert.equal(q.host.querySelector("[data-appointments-alone]"),null);await q.close();
});
test("before a merge is approved, what the closed record holds is said in numbers; a part that does not answer is Not read",async()=>{
 const {readHeld,heldWords}=load(web+"lib/registry/merge-work.ts");
 answer=url=>url.includes("billing-and-cashier")?{body:{OPEN_BILL:2,DEPOSIT:0}}:url.includes("scheduling")?{body:{APPOINTMENT:1,WAITING_PLACE:0}}:url.includes("insurance")?{status:403,body:{error:"permission_denied"}}:{body:{}};
 const held=await readHeld(B.patient);
 assert.match(heldWords(held,"en"),/2 open bill, 1 appointment\..*Not read: insurance, pharmacy\./);assert.match(heldWords(held,"fr"),/2 facture ouverte, 1 rendez-vous\..*Non lu : assurance, pharmacie\./);
 answer=()=>null;const none=heldWords(await readHeld(B.patient),"en");assert.match(none,/^Not read: billing, appointments, insurance, pharmacy\.$/,"silence is never called nothing");
 answer=url=>who(url)??(url.includes("merge-queue")?{body:{merges:[merge],unmerges:[]}}:url.includes("billing-and-cashier")?{body:{OPEN_BILL:1,DEPOSIT:1}}:null);
 const p=await mount(h(load(web+"components/records/RecordsScreen.tsx").RecordsScreen,{screen:"merge-approval-and-history",role:"records"}));await settle();
 await press(button(p.host.querySelector("tbody"),/Approve/));await settle();
 assert.match(p.host.querySelector("#box").textContent,/1 open bill, 1 deposit not used/);await p.close();
});
test("each part's proxy gives the merge check of one record and no more",()=>{
 const x=id(1,2);
 const s=load(web+"lib/scheduling/proxy-policy.ts"),b=load(web+"lib/billing-and-cashier/proxy-policy.ts"),i=load(web+"lib/insurance/proxy-policy.ts");
 assert.ok(s.policy("GET","merge-check/"+x)&&s.scopedQuery("merge-check/"+x,new URLSearchParams()));assert.ok(s.scopedQuery("appointments/without-staff",new URLSearchParams()));
 assert.ok(b.isAllowed("GET","merge-check/"+x));assert.ok(i.policy("GET","merge-check/"+x));assert.equal(i.upstreamRoute("merge-check/"+x),"/api/v1/insurance/merge-check/"+x);
 assert.equal(s.policy("GET","merge-check/all"),false);assert.equal(b.isAllowed("POST","merge-check/"+x),false);
 const spec=read("contracts/openapi/medicuria-merge-check-v1.yaml");
 for(const [f,route] of [["scheduling-core/src/main/java/org/medicuria/scheduling","/api/v1/scheduling/"],["operations-core/src/main/java/org/medicuria/operations/billing","/api/v1/operations/M19/billing/"],["insurance-core/src/main/java/org/medicuria/insurance","/api/v1/insurance/"],["pharmacy-core/src/main/java/org/medicuria/pharmacy","/api/v1/pharmacy/"]]){
  assert.ok(read("services/"+f+"/MergeCheckApi.java").includes('@GetMapping("'+route+'merge-check/{patientRef}")'),route);assert.ok(spec.includes("  "+route+"merge-check/{patientRef}:"),route);}
});
test("the desk asks for Health ID links only when the job holds the right",async()=>{
 const {featureStatuses}=await import(pathToFileURL(path.join(root,web+"lib/app-shell/module-status.mjs")).href);
 const of=programmes=>featureStatuses({programmes})["read.healthIds"];
 assert.equal(of({ok:false,status:403}),"role");assert.equal(of({ok:true,permissions:["programmes:coverage:read"]}),"role");
 assert.equal(of({ok:true,permissions:["programmes:identity:read"]}),"available");assert.equal(of(undefined),"check","not known: the service answers");
 const src=read(web+"components/dashboards/office/ReceptionPages.tsx");
 assert.equal((src.match(/health-id-links\?patientRef=/g)??[]).length,2);
 assert.match(src,/may\?"\/api\/programmes\/proxy\/identity\/health-id-links/);assert.match(src,/if\(!idKey\|\|!mayHid\)return;/);
});
