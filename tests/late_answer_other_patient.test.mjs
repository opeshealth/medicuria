// HAZ-23 (22 December 2026): when a person goes from one patient to the next while the first answer is still on its way, that late answer must never
// be shown under the second patient. Checked on the stay outcome panel, the reception patient detail and the triage handover panel.
// Also: the page that gives new staff a job says so when there is no job to choose, instead of an empty list without a word.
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
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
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

test("the outcome of the stay before never stands under the next patient",async()=>{
 const out=(n,reason)=>({outcomeId:id(5,n),outcome:"DISCHARGED",status:"PROPOSED",reason,proposedAt:"2026-12-22T08:00:00Z",confirmedAt:null});
 answer=url=>url.includes("outcomes-pending")?{body:{truncated:false,items:[{...out(1,"first"),encounterId:A.stay,patientId:A.patient,ownProposal:false},{...out(2,"second"),encounterId:B.stay,patientId:B.patient,ownProposal:false}]}}
  :url.includes("outcome/"+A.stay)?{hold:true,body:out(1,"REASON OF THE FIRST")}:url.includes("outcome/"+B.stay)?{body:out(2,"REASON OF THE SECOND")}
  :url.includes("consent/"+A.stay)?{hold:true,body:{decision:"REFUSED",basis:"PATIENT",recordedAt:"2026-12-22T08:00:00Z"}}:null;
 const {DispositionPanel}=load("apps/web/components/beds/AdtPanel.tsx");
 const p=await mount(h(DispositionPanel,{lang:"en"}));
 const rows=()=>[...document.querySelectorAll("button.button-open")];
 await press(rows()[0]);await press(rows()[1]);
 assert.match(document.body.textContent,/REASON OF THE SECOND/);
 await letGo();
 assert.match(document.body.textContent,/REASON OF THE SECOND/);assert.doesNotMatch(document.body.textContent,/REASON OF THE FIRST/);
 await p.close();
});
test("the reception detail of the patient before never stands under the next patient",async()=>{
 answer=url=>url.includes("read/"+A.patient)?{hold:true,body:{revision:1,legalName:"FIRST PERSON"}}:url.includes("read/"+B.patient)?{body:{revision:1,legalName:"SECOND PERSON"}}:null;
 const {useDetail}=load("apps/web/components/dashboards/office/ReceptionWorkflows.tsx");
 const Show=({id})=>{const {d}=useDetail(id);return h("p",null,d&&d!=="failed"?d.legalName:"reading");};
 const p=await mount(h(Show,{id:A.patient}));await p.show(h(Show,{id:B.patient}));
 assert.equal(p.host.textContent,"SECOND PERSON");await letGo();
 assert.equal(p.host.textContent,"SECOND PERSON");await p.close();
});
test("the triage case before never stands under the next one, and the next one is read",async()=>{
 const row=x=>({patientId:x.patient,caseId:x.stay,stage:"ASSESSED",arrivedAt:"2026-12-22T08:00:00Z"}),asked=[];
 answer=(url,init)=>{
  if(url.includes("facility-queue"))return {body:{items:[row(A),row(B)]}};
  if(url.includes("/history")){const x=url.includes(A.stay)?A:B;return {body:{caseId:x.stay,history:[],nextAfterRevision:null}};}
  if(url.includes("annotations/")){const x=String(init.body).includes(A.stay)?A:B;asked.push(x===A?"A":"B");
   return {hold:x===A,body:{cases:[{caseId:x.stay,revision:3,stage:"ASSESSED",priority:{code:x===A?"FIRSTCASE":"SECONDCASE",labelEn:x===A?"FIRSTCASE":"SECONDCASE",labelFr:"x"}}]}};}
  return null;
 };
 const {TriageCommandPanel}=load("apps/web/components/triage/TriageCommandPanel.tsx");
 const p=await mount(h(TriageCommandPanel,{screen:"M03-S05"}));
 const rows=()=>[...document.querySelectorAll('button.caseButton')];
 await press(rows()[0]);await press(rows()[1]);await letGo();await settle();
 assert.deepEqual(asked,["A","B"],"the second case is read although the first was still being read");
 assert.doesNotMatch(document.body.textContent,/FIRSTCASE/);assert.match(document.body.textContent,/SECONDCASE/);
 await p.close();
});
test("no job to choose: the page for new accounts says so, in both languages",async()=>{
 const {NoJobs}=load("apps/web/components/identity-and-access/admin-it/staff-parts.tsx");
 for(const [lang,empty,unread] of [["en",/No job can be given yet/,/list of jobs could not be read/i],["fr",/Aucun poste ne peut encore être donné/,/liste des postes n’a pas pu être lue/i]]){
  const p=await mount(h(NoJobs,{lang,jobs:[],read:true}));assert.match(p.host.textContent,empty);
  await p.show(h(NoJobs,{lang,jobs:[],read:false}));assert.match(p.host.textContent,unread);
  await p.show(h(NoJobs,{lang,jobs:[{code:"JOB_NURSE"}],read:true}));assert.equal(p.host.textContent,"");
  await p.close();
 }
 assert.match(readFileSync(path.join(root,"apps/web/components/identity-and-access/admin-it/StaffOnboarding.tsx"),"utf8"),/<NoJobs lang=\{lang\} jobs=\{st\.jobs\} read=\{st\.jobsRead\}\/>/);
});
test("a department named in both languages reads in one of them in the list of rooms",()=>{
 const {titleIn}=load("apps/web/lib/service-names.ts");
 assert.equal(titleIn("Medicine|Médecine","en"),"Medicine");assert.equal(titleIn("Medicine|Médecine","fr"),"Médecine");
 assert.equal(titleIn("Consulting room 1","fr"),"Consulting room 1");assert.equal(titleIn("A|B|C","en"),"A|B|C");assert.equal(titleIn("Ward |","en"),"Ward |");
 assert.match(readFileSync(path.join(root,"apps/web/lib/identity-and-access/admin-it/bindings/facility-reads.ts"),"utf8"),/parentDept:titleIn\(dept\?\.title\?\?"",ctx\.lang\)/);
});

// Both patient pickers read the first page of the hospital's patients. When more follow, the picker says how many are shown; when the job cannot search
// it says that too, before anything is pressed, and never leaves a short list to be taken for the whole hospital.
for(const [name,open] of [["PatientPicker",null],["PatientCombobox","click"]])test(name+" says how many patients are shown and when it cannot search",async()=>{
 const pickers=load("apps/web/components/shared-pickers/pickers.tsx"),{ViewerAccess}=load("apps/web/lib/app-shell/viewer-access.ts");
 let follow=true;
 answer=url=>url.includes("/page")?{body:{items:[{patientId:A.patient,identityStatus:"ACTIVE"},{patientId:B.patient,identityStatus:"ACTIVE"}],...(follow?{nextCursor:"next"}:{})}}
  :url.includes("read/")?{body:{legalName:"Name",dateOfBirth:"1990-01-01"}}:null;
 const words=async(lang,right)=>{
  const p=await mount(h(ViewerAccess.Provider,{value:{"read.patientSearch":right}},h(pickers[name],{id:"pick",value:"",onChange(){},lang})));
  if(open){await act(async()=>p.host.querySelector("input[role=combobox]").click());await settle();}
  const out=p.host.textContent;await p.close();return out;
 };
 const may=await words("en","available");
 assert.match(may,/Only the first 2 patients of the hospital are shown\. Search to find another patient\./);assert.doesNotMatch(may,/Your role cannot search/);
 const not=await words("en","role");
 assert.match(not,/Your role cannot search patients by name/);assert.match(not,/Only the first 2 patients of the hospital are shown, and this list cannot reach the others/);
 const fr=await words("fr","role");
 assert.match(fr,/Votre rôle ne permet pas de rechercher un patient/);assert.match(fr,/Seuls les 2 premiers patients de l’hôpital sont affichés/);
 follow=false;assert.doesNotMatch(await words("en","available"),/Only the first/);
});

test("breach record: the slow answer of the case before is not shown under the next case",async()=>{
 const entry=words=>[{found_at:"2026-12-01T08:00:00Z",data_kinds:words,people_count:3,authority_told_at:null,persons_told_at:null,measures:null}];
 answer=url=>url.includes("cases/case-a/breach")?{hold:true,body:entry("Kinds of case A")}:url.includes("cases/case-b/breach")?{body:entry("Kinds of case B")}:null;
 const {BreachRecord}=load("apps/web/components/privacy/BreachRecord.tsx"),view=caseId=>h(BreachRecord,{caseId,lang:"en",open:true,when:v=>String(v??"")});
 const p=await mount(view("case-a"));await p.show(view("case-b"));await letGo();
 const all=()=>p.host.textContent+[...p.host.querySelectorAll("input,textarea")].map(x=>x.value).join(" ");
 assert.match(all(),/Kinds of case B/);assert.doesNotMatch(all(),/Kinds of case A/);await p.close();
});
test("blood unit, patient conversation and appointment: a slow answer is checked against what is open now",()=>{
 const src=f=>readFileSync(path.join(root,"apps/web/components",f),"utf8");
 assert.match(src("blood-bank/BloodBankWorkbench.tsx"),/if\(detailWanted\.current!==id\)return;/);
 assert.match(src("patient-portal/PortalStaffDesk.tsx"),/if\(wanted\.current!==id\)return;/);
 assert.equal(src("scheduling/SchedulingWorkbench.tsx").match(/if\(shownAppointment\.current!==id\)return;/g).length,2);
});

const dose=(x,n,word)=>({doseId:id(7,n),orderId:id(8,n),patientId:x.patient,orderVersion:1,scheduledAt:"2026-12-23T08:00:00Z",overdue:false,late:false,status:"DUE",medicationDisplay:word,medication:"s | m"+n,doseValue:"1",unit:"s | u",route:"s | r"});
const roundWork=[dose(A,1,"FIRSTMEDICINE"),dose(B,2,"SECONDMEDICINE")];
const roundAnswer=(url,holdFirst)=>url.includes("worklist")?{body:{items:roundWork,withoutTimes:[]}}
 :url.includes("mar/"+A.patient)?{hold:holdFirst,body:{patientId:A.patient,doses:[roundWork[0]]}}:url.includes("mar/"+B.patient)?{body:{patientId:B.patient,doses:[roundWork[1]]}}
 :url.includes("pickLists")?{body:{identityMethods:[],reasonCodes:{}}}:url.includes("witnessRequests")?{body:{items:[]}}:null;
const byWord=(host,word)=>[...host.querySelectorAll("button")].filter(b=>b.textContent.trim()===word);
test("medicines round: the slow list of the first patient never stands under the second patient",async()=>{
 answer=url=>roundAnswer(url,true);
 const {NurseMedicationRound}=load("apps/web/components/nursing/NurseMedicationRound.tsx");
 const p=await mount(h(NurseMedicationRound));
 const rowOf=word=>[...p.host.querySelectorAll("tbody tr")].find(r=>r.textContent.includes(word))?.querySelector("[data-action] button");
 await press(rowOf("FIRSTMEDICINE"));
 assert.doesNotMatch(p.host.textContent,/FIRSTMEDICINE|SECONDMEDICINE/,"nothing is shown before the answer");
 await press(byWord(p.host,"Next patient")[0]);
 assert.match(p.host.textContent,/SECONDMEDICINE/);
 await letGo();
 assert.match(p.host.textContent,/SECONDMEDICINE/);assert.doesNotMatch(p.host.textContent,/FIRSTMEDICINE/);
 await p.close();
});
test("medicines round: back to the list and the second patient, the first answer still on its way",async()=>{
 answer=url=>roundAnswer(url,true);
 const {NurseMedicationRound}=load("apps/web/components/nursing/NurseMedicationRound.tsx");
 const p=await mount(h(NurseMedicationRound));
 const rowOf=word=>[...p.host.querySelectorAll("tbody tr")].find(r=>r.textContent.includes(word))?.querySelector("[data-action] button");
 await press(rowOf("FIRSTMEDICINE"));await press(byWord(p.host,"Back")[0]??[...p.host.querySelectorAll("button")].find(b=>/round|back/i.test(b.textContent)));
 await press(rowOf("SECONDMEDICINE"));await letGo();
 assert.match(p.host.textContent,/SECONDMEDICINE/);assert.doesNotMatch(p.host.textContent,/FIRSTMEDICINE/);
 await p.close();
});
test("giving and recording belong to the patient shown: every page drops a late answer about the one before",()=>{
 const src=f=>readFileSync(path.join(root,"apps/web/components",f),"utf8");
 const round=src("nursing/NurseMedicationRound.tsx");
 assert.match(round,/const mar=marRead&&cur&&marRead\.patientId\.toLowerCase\(\)===cur\.toLowerCase\(\)\?marRead:null;/);
 assert.equal(round.match(/if\(!shownHere\(d\)\)return toast\(t\("tOtherPatient"\)\);/g).length,2,"give and not given refuse a dose of another list");
 assert.equal(round.match(/if\(moved\(\)\)return toast/g).length,2,"nothing is sent when the patient changed between two steps");
 assert.match(src("dashboards/nurse/NurseDashboard.tsx"),/<NurseVitalsRecord key=\{recording\.patientId\+":"\+recording\.encounterId\}/);
 assert.equal(src("dose-administration/DoseAdministrationWorkbench.tsx").match(/if\(now\.current\.(dose|checkId)!==/g).length,4);
 assert.match(src("medication/MedicationWorkbench.tsx"),/if\(detailAsked\.current!==id\)return;[\s\S]*if\(reconAsked\.current!==id\)return;/);
 assert.match(src("blood-bank/BloodBankWorkbench.tsx"),/if\(choices\.current===chosen\)\{setSelected\(next\)/);
 assert.match(src("wards-maternity/MaternityDrawn.tsx"),/if\(birthNow\.current!==birth\)return;[\s\S]*if\(labourNow\.current===labour\)setReadings/);
 assert.match(src("app-shell/AppShell.tsx"),/if\(res\.ok\)\{forgetSession\(\);tellTabs\("signedOut"\);/);
});
