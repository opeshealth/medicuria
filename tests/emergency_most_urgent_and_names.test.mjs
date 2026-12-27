// The lists of the emergency department: "Most urgent" follows the hospital's own order of priorities on every page, and every row has a name
// or says that the name could not be read.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {parseQueue} from "../apps/web/lib/dashboards/triage.mjs";
import * as next from "../apps/web/lib/triage/next-patient.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json")),{JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html>",{url:"https://hospital.test/workforce/emergency"});
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent","CustomEvent"])globalThis[k]=dom.window[k];
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
globalThis.window=dom.window;for(const k of ["addEventListener","removeEventListener"])globalThis[k]=dom.window[k].bind(dom.window);dom.window.print=()=>{};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
let address="view=patients",lang="en";
const went=[];
const cache=new Map(),papers=[];
/** The real files, translated; only the address and the language are given by the test. */
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name.startsWith("react-dom"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push:u=>went.push(u),replace:u=>went.push(u)}),useSearchParams:()=>new URLSearchParams(address),usePathname:()=>"/workforce/emergency"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,...p})=>h("a",p,children)};
  // The one print engine is proved in one_print_engine; here only what the paper says is read.
  if(name.endsWith("print/PrintPreview"))return {printDocument:doc=>papers.push(doc),PrintPreview:()=>null};
  if(name.endsWith("lang-sync"))return {useShellLanguage:()=>[lang,()=>{}]};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name)),ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>/\.[a-z]+$/.test(base+e)&&existsSync(path.join(root,base+e)));
   if(ext===undefined)throw Error("not found: "+name);
   return /\.mjs$/.test(base+ext)?createRequire(file)(path.join(root,base+ext)):load(base+ext);
  }
  return createRequire(file)(name);
 },module,module.exports);
 return module.exports;
}
const id=(n,k="a")=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,"0")}`,at=m=>new Date(Date.UTC(2026,11,26,8,m)).toISOString();
const row=(n,o={})=>({caseId:id(n,"c"),patientId:id(n),stage:"WAITING",arrivedAt:at(n),emergency:false,firstLook:null,priorityCode:null,...o});
const five=["RED","ORANGE","YELLOW","GREEN","BLUE"].map(code=>({code,en:code,fr:code}));
const order=(rows,labels,gone)=>next.byUrgency(rows,labels,gone).map(r=>Number(r.caseId.slice(-12)));

test("an emergency waiting for triage, then the hospital's own order, then the longest wait",()=>{
 const rows=[row(1,{priorityCode:"BLUE"}),row(2,{priorityCode:"GREEN"}),row(3),row(4,{priorityCode:"RED",stage:"HANDED_OVER"}),row(5,{emergency:true}),row(6,{priorityCode:"ORANGE"}),row(7,{saidEmergency:true}),row(8,{priorityCode:"RED"}),row(9,{priorityCode:"YELLOW"}),row(10,{priorityCode:"OLD_CODE"})];
 assert.deepEqual(order(rows,five),[5,7,4,8,6,3,10,9,2,1]);
 assert.deepEqual(order(rows,[...five].reverse()).filter(n=>[1,2,4,6,8,9].includes(n)),[1,2,9,6,4,8],"another hospital, another order");
 assert.deepEqual(order([row(1,{emergency:true,priorityCode:"GREEN"}),row(2,{priorityCode:"RED"})],five),[2,1],"once triaged, the priority given counts");
 assert.deepEqual(order(rows,five,r=>r.priorityCode==="RED").slice(-2),[4,8],"who has left comes last");
});
test("an open escalation stands first whatever its priority code says; once resolved the code counts again",()=>{
 for(const labels of [five,[],null,undefined]){
  const rows=[row(1,{emergency:true}),row(2,{priorityCode:"RED"}),row(3),row(9,{priorityCode:"BLUE",emergency:true,manualEscalation:true})];
  assert.equal(order(rows,labels)[0],9);
 }
 assert.deepEqual(order([row(1,{priorityCode:"BLUE",manualEscalation:false}),row(2,{priorityCode:"GREEN"})],five),[2,1]);
 assert.deepEqual(order([row(1,{priorityCode:"BLUE",manualEscalation:true}),row(2,{priorityCode:"GREEN"})],five,r=>r.manualEscalation),[2,1],"who has left stays last");
});
test("who is being treated stands by the priority code, waiting again counts as waiting",()=>{
 const {beingTreated:treated}=load("apps/web/components/dashboards/triage/emergency/ed-context.tsx"),worse=o=>row(9,{priorityCode:"BLUE",emergency:true,manualEscalation:true,stage:"PRIORITIZED",...o});
 for(const [r,c,yes] of [[worse(),undefined,false],[worse(),{stage:null,outcome:null},false],[worse(),{stage:"TREATMENT"},true],[worse(),{stage:"LEAVING"},true],[worse(),{stage:"OBSERVATION"},false],[worse({ticket:"withDoctor"}),{stage:"OBSERVATION"},true],[worse(),{outcome:"ADMITTED"},true],[worse({stage:"HANDED_OVER"}),undefined,true],
  [worse({ticket:"withDoctor"}),undefined,true],[worse({ticket:"waiting"}),undefined,false],[worse({ticket:"waiting"}),{stage:"TREATMENT"},false],[worse({ticket:"waiting"}),{stage:"OBSERVATION"},false]]){
  assert.equal(treated(r,c),yes,JSON.stringify([r.stage,r.ticket,c]));
  assert.deepEqual(next.byUrgency([r,row(10,{priorityCode:"RED"})],five,()=>false,x=>treated(x,x===r?c:undefined)).map(x=>x.priorityCode),yes?["RED","BLUE"]:["BLUE","RED"]);
 }
 assert.deepEqual(next.byUrgency([worse(),row(10,{emergency:true})],null,()=>false,r=>!!r.manualEscalation).map(r=>r.emergency&&!r.manualEscalation),[true,false],"also without the hospital's order");
 const ticket=standing=>parseQueue({truncated:false,items:[{...worse(),standing}]})[0].ticket,at=(outcome,ticketState=null)=>({handoff:{outcome,pointId:id(1,"d")},ticketState});
 assert.deepEqual([at("QUEUED","IN_CONSULTATION"),at("CONSULTED"),at("QUEUED","WAITING"),at("QUEUED","CALLED"),{handoff:{outcome:"NONE",pointId:null},ticketState:null},null,undefined].map(ticket),["withDoctor","withDoctor","waiting","waiting",undefined,undefined,undefined]);
});
test("an unknown priority is never below a known low one, however many levels the hospital has",()=>{
 const l=(...en)=>en.map(x=>({code:x,en:x,fr:x}));
 for(const labels of [l("Emergency","Non-urgent"),l("Emergency","Urgent","Routine"),l("Immediate","Very urgent","Standard","Non-urgent"),five]){
  const got=order([...labels.map((x,i)=>row(i+1,{priorityCode:x.code})),row(9)],labels);
  assert.equal(got[0],1);assert.ok(got.indexOf(9)<got.indexOf(labels.length),labels.map(x=>x.en).join());
 }
 assert.deepEqual(order([row(3,{priorityCode:"RED"}),row(2),row(1,{priorityCode:"BLUE"}),row(4,{emergency:true})],null),[4,1,2,3],"order not read: emergencies, then the wait");
});

/** 103 patients: the Immediate one arrived 98th, 101 has a name, the register gives none for 102 and cannot be read for 103. */
let people=Array.from({length:103},(_,i)=>row(i+1,{stage:"PRIORITIZED",priorityCode:i+1===98?"P1":"P4"}));
const asked=[];
let answerNames=()=>true,labelsRead=true,labelsAnswer=200,active=true,away=true,cases=[];
/** The refresh of the page and the second try of the names are pressed by the test, not waited for. */
const refresh=[],later=[],timeout=globalThis.setTimeout;
dom.window.setInterval=f=>refresh.push(f);dom.window.clearInterval=n=>{refresh[n-1]=null;};
globalThis.setTimeout=(f,ms,...a)=>ms>=30_000?later.push(f):timeout(f,ms,...a);
globalThis.fetch=async url=>{
 const u=new URL(String(url),"https://hospital.test"),json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
 if(u.pathname==="/api/clinical/triage/facility-queue")return json({items:u.searchParams.get("view")==="FACILITY_QUEUE"?people:[],truncated:false,facilityId:id(1,"f"),view:u.searchParams.get("view"),canReadPriorityNames:labelsRead});
 if(u.pathname==="/api/clinical/triage/acuity-labels")return json({active:active&&{labels:[{code:"P1",rank:1,labelEn:"Immediate",labelFr:"Immédiat"},{code:"P4",rank:4,labelEn:"Standard",labelFr:"Standard"}]}},labelsAnswer);
 if(u.pathname==="/api/clinical/triage/emergency/board"&&cases.length)return json({since:at(0),cases,casesNotShown:0,arrivalsByMode:{},outcomesBySex:{},observationBedsInUse:0,deaths:[],deathsNotShown:0});
 if(u.pathname==="/api/registry/proxy/names"){
  await answerNames();const ids=u.searchParams.get("ids").split(",");asked.push(ids.length);
  if(away&&ids.includes(id(103)))return json({},500);
  return json({items:ids.filter(x=>x!==id(102)).map(patientId=>({patientId,legalName:"SYNTHETIC Patient "+Number(patientId.slice(-12))}))});
 }
 if(u.pathname.startsWith("/api/registry/proxy/read/")){const patientId=u.pathname.split("/").at(-1);return away&&patientId===id(103)?json({},500):patientId===id(102)?json({},404):json({patientId,legalName:"SYNTHETIC Patient "+Number(patientId.slice(-12))});}
 return json({},404);
};
// A page left open by a failed test would keep the run alive with its refresh timer.
const pages=[];test.afterEach(async()=>{for(const close of pages.splice(0))await close();});
const settle=async()=>{for(let i=0;i<12;i++)await act(async()=>{await new Promise(r=>setTimeout(r,25));});};
/** Who is signed in, as the shell says it; null: not said. */
let signedIn=null;
async function open(view,language){
 refresh.length=later.length=0;
 address="view="+view;lang=language;load("apps/web/lib/registry/names-together.ts").forgetNames();
 const {EmergencyWorkspace}=load("apps/web/components/dashboards/triage/emergency/EmergencyWorkspace.tsx"),{CurrentStaff}=load("apps/web/components/app-shell/CurrentStaff.tsx");
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>page.render(h(CurrentStaff.Provider,{value:signedIn},h(EmergencyWorkspace,{profile:"JOB-CHARGENURSE"}))));await settle();
 const rows=()=>[...host.querySelectorAll("tbody tr")].map(r=>r.textContent);
 pages.push(()=>act(async()=>{page.unmount();host.remove();}));
 return {host,rows,type:async v=>{const el=host.querySelector("input[type=search]");await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(el,v);el.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});}};
}
/** Presses "Print list" and gives the rows of the sheet. */
async function printed(p){
 await act(async()=>[...p.host.querySelectorAll("button")].find(b=>/Print list|Imprimer la liste/.test(b.textContent)).click());await settle();
 return papers.at(-1).sections.find(s=>s.type==="table").rows.map(r=>r.join(" ")+" ");
}
for(const [language,none] of [["en","Name not available"],["fr","Nom non disponible"]])test("the page: the most urgent first, a name for every row, and words where there is none ("+language+")",async()=>{
 asked.length=0;const p=await open("patients",language),rows=p.rows();
 assert.equal(rows.length,103);assert.match(rows[0],/SYNTHETIC Patient 98\D/);assert.match(rows[1],/SYNTHETIC Patient 1\D/);
 assert.equal(rows.filter(r=>r.includes("SYNTHETIC Patient")).length,101);assert.equal(rows.filter(r=>r.includes(none)).length,2);
 assert.ok(asked.every(n=>n<=50)&&asked.reduce((a,b)=>a+b)>=103,"read in parts the registry accepts");
 await p.type("patient 101");assert.equal(p.rows().length,1);assert.match(p.rows()[0],/SYNTHETIC Patient 101/);
 assert.ok(!p.host.querySelector("[data-order-unread]"));
 const home=await open("home",language);assert.match(home.rows()[0],/SYNTHETIC Patient 98\D/,"the home agrees");
});
test("a name still on its way is not called unavailable",async()=>{
 let give;answerNames=()=>new Promise(r=>{(give??=[]).push(r);});
 const p=await open("patients","en");assert.equal(p.rows().length,103);assert.ok(!p.host.textContent.includes("Name not available"));
 answerNames=()=>true;give.forEach(r=>r());await settle();assert.match(p.rows()[0],/SYNTHETIC Patient 98/);
});
for(const [language,words] of [["en",/order of priorities is not available here/],["fr",/ordre des priorités de l’hôpital n’est pas disponible ici/]])test("without the hospital's order the list says what it follows ("+language+")",async()=>{
 labelsRead=false;const p=await open("patients",language);
 assert.match(p.host.querySelector("[data-order-unread]").textContent,words);assert.match(p.rows()[0],/SYNTHETIC Patient 1\D/);
 labelsRead=true;
});
test("a patient who got worse is first on the home, the lists and the print, and is the one the doctor takes next",async()=>{
 const before=people;people=people.map((r,i)=>i===70?{...r,emergency:true,manualEscalation:true}:r);
 try{for(const order of [true,null]){active=order;
  const p=await open("patients","en");assert.match(p.rows()[0],/SYNTHETIC Patient 71\D/);assert.match((await printed(p))[0],/SYNTHETIC Patient 71\D/);
  const home=await open("home&role=doctor","en");assert.match(home.rows()[0],/SYNTHETIC Patient 71\D/);
  went.length=0;await act(async()=>[...home.host.querySelectorAll("button")].find(x=>/Take next/.test(x.textContent)).click());
  assert.match(went.join()+dom.window.location.href,new RegExp("case="+id(71,"c")));
 }}finally{people=before;active=true;}
});
for(const [language,words] of [["en",/order of priorities is not available here/],["fr",/ordre des priorités de l’hôpital n’est pas disponible ici/]])test("the home and the print say it too, and the order comes back at the next refresh ("+language+")",async()=>{
 labelsAnswer=500;
 try{
  const home=await open("home",language);assert.match(home.host.querySelector("[data-order-unread]")?.textContent??"",words);
  const p=await open("patients",language);assert.match(p.rows()[0],/SYNTHETIC Patient 1\D/);
  await printed(p);
  assert.match(JSON.stringify(papers.at(-1)),words);
  labelsAnswer=200;await act(async()=>{for(const f of refresh)f?.();});await settle();
  assert.match(p.rows()[0],/SYNTHETIC Patient 98\D/);assert.ok(!p.host.querySelector("[data-order-unread]"));
 }finally{labelsAnswer=200;}
});
test("a name that could not be read is asked again and then shown",async()=>{
 const p=await open("patients","en");assert.equal(p.rows().filter(r=>r.includes("Name not available")).length,2);
 try{away=false;assert.ok(later.length);await act(async()=>{for(const f of later.splice(0))f();});await settle();
  assert.ok(p.rows().some(r=>/SYNTHETIC Patient 103\D/.test(r)));assert.equal(p.rows().filter(r=>r.includes("Name not available")).length,1,"a refused name is not asked again");assert.equal(later.length,0);
 }finally{away=true;}
});
test("a waiting Immediate patient stands before a treated one with an open escalation, on the lists and in Take next",async()=>{
 const before=people,inCare={71:{},72:{standing:{handoff:{outcome:"QUEUED",pointId:id(1,"d")},ticketState:"IN_CONSULTATION"}}};
 people=people.map((r,i)=>inCare[i+1]?{...r,emergency:true,manualEscalation:true,...inCare[i+1]}:r);
 cases=[{caseId:id(71,"c"),patientId:id(71),arrivalMode:null,stage:"TREATMENT",observationBed:null,outcome:null,outcomeAt:null,lastAt:at(100)}];
 try{
  const p=await open("patients","en"),rows=p.rows();assert.match(rows[0],/SYNTHETIC Patient 98\D/);assert.equal(rows.length,103,"nobody is hidden");
  for(const n of [71,72])assert.match(rows.find(r=>new RegExp("SYNTHETIC Patient "+n+"\\D").test(r)),/Escalated/,"the red mark stays");
  const home=await open("home&role=doctor","en");assert.match(home.rows()[0],/SYNTHETIC Patient 98\D/);
  went.length=0;await act(async()=>[...home.host.querySelectorAll("button")].find(x=>/Take next/.test(x.textContent)).click());
  assert.match(went.join()+dom.window.location.href,new RegExp("case="+id(98,"c")));
  // Only patients in care left (72: a consultation begun, perhaps paused or back from the laboratory): they are on the home and offered.
  people=people.filter((_,i)=>inCare[i+1]);
  const only=await open("home&role=doctor","en");assert.equal(only.rows().length,2);assert.ok(!/Nothing (is )?waiting/.test(only.host.textContent));
  assert.match(only.rows()[0],/Patient 71\D.*In treatment/);assert.match(only.rows()[1],/Patient 72\D.*Handed to a doctor/);
  people=people.slice(1);cases=[];const paused=await open("home&role=doctor","fr");went.length=0;
  assert.match(paused.rows()[0],/Patient 72\D.*Confié à un médecin/);assert.ok(!/Rien (n’est )?en attente/.test(paused.host.textContent));
  await act(async()=>paused.host.querySelector(".hero button").click());assert.match(went.join()+dom.window.location.href,new RegExp("case="+id(72,"c")));
  people=before.map((r,i)=>inCare[i+1]?{...r,emergency:true,manualEscalation:true,...inCare[i+1]}:r).filter((_,i)=>inCare[i+1]);
  assert.equal((await open("patients","en")).rows().length,2);
 }finally{people=before;cases=[];}
});
test("the doctor's list: who waits first, then who is in care, nobody without an outcome left out",()=>{
 const {doctorList}=load("apps/web/components/dashboards/triage/emergency/ed-context.tsx"),up={emergency:true,manualEscalation:true},r=(n,o)=>row(n,{stage:"PRIORITIZED",priorityCode:"BLUE",...o});
 const rows=[r(1,{priorityCode:"RED"}),r(2),r(3,up),r(4,{...up,ticket:"withDoctor"}),r(5,{priorityCode:"RED"}),r(6,{stage:"HANDED_OVER"}),r(7),r(8,{stage:"HANDED_OVER"}),r(9,{stage:"ASSESSED",priorityCode:null}),r(10,{stage:"WAITING",priorityCode:null})];
 // 3: a nurse gave an observation bed before any doctor. 5: treated. 6: treated after the hand-over. 7: outcome given. 8: left. 10: still to triage.
 const states=new Map(Object.entries({3:{stage:"OBSERVATION"},5:{stage:"TREATMENT"},6:{stage:"TREATMENT"},7:{stage:"TREATMENT",outcome:"ADMITTED"}}).map(([n,c])=>[id(n,"c"),c]));
 const list=care=>doctorList(rows,states,five,care).map(x=>Number(x.caseId.slice(-12)));
 assert.deepEqual(list(true),[3,1,9,2,4,5,6]);assert.deepEqual(list(false),[3,1,9,2],"while the waiting are still being read, nobody in care is offered before them");
});
test("an observation bed before any doctor, with an open escalation, stands first on the home and in Take next",async()=>{
 const before=people;people=people.map((r,i)=>i===70?{...r,emergency:true,manualEscalation:true}:r);
 cases=[{caseId:id(71,"c"),patientId:id(71),arrivalMode:null,stage:"OBSERVATION",observationBed:"OBS 1",outcome:null,outcomeAt:null,lastAt:at(100)}];
 try{
  assert.match((await open("patients","en")).rows()[0],/SYNTHETIC Patient 71\D/);
  const home=await open("home&role=doctor","en");assert.match(home.rows()[0],/SYNTHETIC Patient 71\D/);
  went.length=0;await act(async()=>home.host.querySelector(".hero button").click());assert.match(went.join()+dom.window.location.href,new RegExp("case="+id(71,"c")));
 }finally{people=before;cases=[];}
});
test("\"Nothing waiting\" is not said while somebody in care could not be read, and is said once all is known",async()=>{
 const before=people;people=[];
 const state=(n,o)=>({caseId:id(n,"c"),patientId:id(n),arrivalMode:null,stage:"TREATMENT",observationBed:null,outcome:null,outcomeAt:null,lastAt:at(100),...o});
 try{for(const [c,said] of [[[state(1)],false],[[],false],[[state(1,{stage:null})],true]]){
  cases=c;const home=await open("home&role=doctor","en");assert.equal(/Nothing (is )?waiting/.test(home.host.textContent),said,JSON.stringify(c));
 }}finally{people=before;cases=[];}
});

/** The buttons of one emergency file (owner request 27 December 2026): the drawn steps are there, and no button is left that the service refuses. */
const outcomeRow=(o={})=>({caseId:id(1,"c"),patientId:id(1),arrivalMode:null,stage:null,observationBed:null,outcome:null,outcomeAt:null,lastAt:at(100),...o});
async function file({role="charge",tab="",one={},step=null,events=[],alone,resus=null,lang:l="en"}){
 people=[row(1,one)];cases=step?[outcomeRow(step)]:[];
 const real=globalThis.fetch,sent=[];
 globalThis.fetch=async(url,init)=>{const p=new URL(String(url),"https://hospital.test").pathname,json=(b,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{"content-type":"application/json"}});
  if(init?.method==="POST"){sent.push([p,JSON.parse(init.body)]);return json({ok:true},201);}
  if(p==="/api/clinical/triage/emergency/settings")return json({settings:{version:1,observationBeds:["OBS 1"],arrivalModes:[],commonConcerns:[],changedBy:null,changedAt:null,outcomeSecondPerson:!alone}});
  if(p.endsWith("/events"))return json({events,eventsNotShown:0});
  if(resus&&p.endsWith("/resuscitation"))return json({record:resus});
  return real(url,init);};
 const p=await open("patients&case="+id(1,"c")+"&patient="+id(1)+"&role="+role+(tab?"&tab="+tab:""),l);
 const words=()=>[...p.host.querySelectorAll(".stack button,.stack a")].map(b=>b.textContent.trim());
 return {...p,words,sent,press:async t=>{await act(async()=>[...p.host.querySelectorAll("button")].find(b=>b.textContent.trim()===t).click());await settle();},end:()=>{globalThis.fetch=real;}};
}
const keep=async body=>{const before=people;try{await body();}finally{people=before;cases=[];}};
for(const alone of [true,false])test("a patient who left while waiting is recorded on the file, "+(alone?"and confirmed where one person is enough":"and another person confirms"),()=>keep(async()=>{
 const p=await file({alone});
 try{
  await p.press("Left without being seen");
  const how=p.host.querySelector("#f-how");await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(how,"SYNTHETIC looked outside");how.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
  await act(async()=>p.host.querySelector("button[type=submit]").click());await settle();
  const steps=p.sent.filter(([u])=>u.endsWith("/events")).map(([,b])=>[b.kind,b.code]);
  assert.deepEqual(steps,alone?[["OUTCOME","LEFT_UNSEEN"],["OUTCOME_CONFIRMED","LEFT_UNSEEN"]]:[["OUTCOME","LEFT_UNSEEN"]]);
  assert.match(p.host.textContent,alone?/The file is closed/:/once the outcome is confirmed/);
 }finally{p.end();}
}));
test("the steps of the file follow the patient: treatment, observation, outcome",()=>keep(async()=>{
 const has=async(o,yes,no)=>{const p=await file(o);try{const w=p.words();for(const x of yes)assert.ok(w.includes(x),x+" in "+w);for(const x of no)assert.ok(!w.includes(x),x+" not in "+w);}finally{p.end();}};
 const treated={priorityCode:"P1",stage:"HANDED_OVER"};
 await has({role:"doctor",one:treated,step:{stage:"TREATMENT"}},["Decide outcome","Move to observation"],["Confirm outcome","Left without being seen","Change bed"]);
 await has({role:"nurse",one:treated,step:{stage:"OBSERVATION"}},["Change bed","Back to treatment","Escalate"],["Decide outcome","Left without being seen"]);
 await has({role:"doctor",one:treated,step:{stage:"LEAVING",outcome:"DISCHARGED",outcomeAt:at(90)}},["Confirm outcome"],["Decide outcome","Move to observation","Second opinion on priority"]);
 await has({role:"doctor",tab:"outcome",one:treated,step:{stage:"TREATMENT"}},["Decide outcome"],["Confirm outcome"]);
 await has({role:"nurse",tab:"obs",one:treated,step:{stage:"TREATMENT"}},[],["Record review"]);
 await has({role:"director",one:treated,step:{outcome:"DISCHARGED",outcomeAt:at(90)}},["Confirm outcome"],["Escalate"]);
 // Somebody who left is not in the triage chip any more.
 people=[row(1),row(2)];cases=[outcomeRow({outcome:"LEFT_UNSEEN",outcomeAt:at(90)})];
 const list=await open("patients","en");assert.match([...list.host.querySelectorAll("button")].map(b=>b.textContent).find(x=>/^Waiting for triage/.test(x)),/1\D*$/);
}));
test("the person whose own outcome waits for somebody else is told so, and is not offered to confirm it",()=>keep(async()=>{
 const step={stage:"LEAVING",outcome:"DISCHARGED",outcomeAt:at(90),outcomeBy:id(8,"b")},one={priorityCode:"P1",stage:"HANDED_OVER"},confirm="Confirm outcome";
 const look=async(who,o={})=>{signedIn=who;const p=await file({role:"doctor",one,step,tab:"outcome",...o});try{return [p.words().includes(confirm),/asks a second person to confirm/.test(p.host.textContent)];}finally{p.end();signedIn=null;}};
 assert.deepEqual(await look(id(8,"b")),[false,true]);
 assert.deepEqual(await look(id(8,"b"),{tab:""}),[false,false],"nor on the summary");
 assert.deepEqual(await look(id(9,"b")),[true,false],"another doctor confirms");
 assert.deepEqual(await look(id(8,"b"),{alone:true}),[true,false],"one person is enough where the hospital says so");
 const home=async who=>{signedIn=who;const p=await file({role:"doctor",one,step});p.end();const real=globalThis.fetch;
  globalThis.fetch=async(u,i)=>String(u).endsWith("/emergency/settings")?new Response(JSON.stringify({settings:{version:1,observationBeds:[],arrivalModes:[],commonConcerns:[],changedBy:null,changedAt:null,outcomeSecondPerson:true}}),{status:200,headers:{"content-type":"application/json"}}):real(u,i);
  try{const o=await open("home&role=doctor","en");const b=o.host.querySelector("#em-confirm").closest(".cx-card").querySelector("tbody button");assert.ok(b,o.host.textContent);return b.textContent.trim();}finally{globalThis.fetch=real;signedIn=null;}};
 assert.equal(await home(id(8,"b")),"Open");assert.equal(await home(id(9,"b")),"Confirm");
}));
test("a patient who is being resuscitated cannot be recorded as gone",()=>keep(async()=>{
 const resus={caseId:id(1,"c"),patientId:id(1),episodeId:id(3,"d"),running:true,startedAt:at(90),startedBy:id(8,"b"),leaderStaffId:id(8,"b"),entries:[]};
 for(const [r,offered] of [[null,true],[resus,false],[{...resus,running:false,endedAt:at(91)},true]]){const p=await file({resus:r});try{assert.equal(p.words().includes("Left without being seen"),offered);}finally{p.end();}}
}));
test("the paper of a confirmed outcome is on the file; an unsigned death paper is not",()=>keep(async()=>{
 const ev=(kind,code)=>({eventId:id(kind.length,"e"),caseId:id(1,"c"),patientId:id(1),kind,code,note:"SYNTHETIC summary",recordedBy:id(7,"b"),recordedAt:at(90)});
 for(const [code,l,title] of [["TRANSFERRED","en","Transfer letter"],["DISCHARGED","fr","Résumé de sortie"],["LEFT_AGAINST_ADVICE","en","Left against advice form"]]){
  const p=await file({role:"doctor",tab:"documents",lang:l,one:{stage:"HANDED_OVER"},step:{outcome:code,outcomeAt:at(90),outcomeConfirmedAt:at(91),outcomeConfirmedBy:id(8,"b")},events:[ev("OUTCOME",code)]});
  try{assert.ok(p.words().includes(title),p.words().join());await p.press(title);const paper=papers.at(-1);assert.equal(paper.title,title);assert.match(JSON.stringify(paper),/SYNTHETIC summary/);assert.equal(paper.signs?.length??0,code==="LEFT_AGAINST_ADVICE"?1:0,"only the refusal is signed by the patient");}finally{p.end();}
 }
 const d=await file({role:"doctor",tab:"documents",step:{outcome:"DECEASED",outcomeAt:at(90),outcomeConfirmedAt:at(91),mortuarySentAt:at(92)},events:[ev("OUTCOME","DECEASED"),{...ev("MORTUARY_SENT",null),party:"SYNTHETIC receiver",sealNumber:"S 1"}]});
 try{assert.ok(d.words().includes("Belongings and custody form"),d.words().join());assert.ok(!d.words().some(x=>/Death|summary/.test(x)));}finally{d.end();}
}));
test("a request the stock office has served is received in one press; the emergency accesses are read by management only",()=>{
 const screens=readFileSync(path.join(root,"apps/web/components/dashboards/triage/emergency/EdScreens.tsx"),"utf8"),views=readFileSync(path.join(root,"apps/web/components/dashboards/triage/emergency/EmergencyViews.tsx"),"utf8");
 assert.match(screens,/quantityIssued>l\.quantityReceived\)\?<Btn primary icon=\{PackageCheck\}[^\n]*stepHref\(requestHref,"receive"\)/);
 assert.doesNotMatch(screens,/f\.open\("stockCancel"/,"no form that cannot be saved");
 assert.match(views,/reads=ed\.role==="director",used=useAccessUsed\(reads\)/);
 assert.match(views,/!detail\.patientId&&mayArrive\?<Btn icon=\{UserPlus\}/);
});
