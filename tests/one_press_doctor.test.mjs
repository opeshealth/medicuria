// Owner, 24 December 2026: "Consult" opens the patient ready to write, and signing and finishing is one press. These tests press the real buttons.
import test,{after} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {answerIn} from "../apps/web/lib/consultation/triage-rows.mjs";
import {listFor} from "../apps/web/lib/medication/pick-list.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/consultation"});
// The print preview measures its window; jsdom has no such observer.
globalThis.ResizeObserver??=class{observe(){}disconnect(){}};
for(const k of ["document","HTMLElement","HTMLDialogElement","Element","Node","Event","MouseEvent","CustomEvent"])if(dom.window[k])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
Object.defineProperty(dom.window.navigator,"locks",{value:{request:(_key,work)=>work()},configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const P="b0000000-0000-4000-8000-000000000001",V="c0000000-0000-4000-8000-000000000001",T="a0000000-0000-4000-8000-000000000001";
let pushed=[],handed=null,noteState,picker=null;
const nothing=new Proxy({},{get:(_,k)=>k==="__esModule"?true:()=>null});
/** Pieces of the page that these tests are not about; the workspace itself, the queue commands and the finish are the real code. */
const stubs={
 "/ConsultationOverview":{__esModule:true,default:p=>h("div",{"data-chart":p.encounterId},p.finishAction)},
 "/use-visit-note":{useVisitNote:()=>({state:noteState,current:()=>noteState,flush:async()=>true,sign:async()=>{calls.push("SIGN");return true;}})},
 "/PatientContext":{PatientContextBar:p=>{picker=p;return h("div",{"data-picker":""},p.children);},takeHandedPatient:()=>{const v=handed;handed=null;return v;}},
 "/ConsultationsPage":{ConsultationsPage:()=>h("div",{"data-list":""})},
 "/CareConsentNotice":nothing,"/DeathMark":nothing,"/QueueTriageRecord":nothing,"/CareChartLink":nothing,"/EncounterCommands":nothing,
};
function loader(stubbed){
 const cache=new Map();
 const load=relative=>{
  const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
  const module={exports:{}};cache.set(file,module);
  if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
  const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
  const from=createRequire(file);
  new Function("require","module","exports",out)(name=>{
   if(name==="react"||name.startsWith("react/")||name.startsWith("react-dom"))return app(name);
   if(name==="next/navigation")return {useRouter:()=>({push:x=>pushed.push(x),replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/consultation"};
   if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>h("a",p,children)};
   if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
   if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
   if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{},timeZone:"Africa/Douala"}),showTime:v=>String(v),facilityZone:()=>"Africa/Douala",facilityToday:()=>"2026-12-24",facilityDayOf:()=>"2026-12-24",showDate:v=>String(v),facilityProfileRead:async()=>null};
   if(stubbed)for(const [end,value] of Object.entries(stubs))if(name.endsWith(end))return value;
   if(name.startsWith(".")){
    const base=path.relative(root,path.resolve(path.dirname(file),name));
    const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
    if(ext===undefined)throw Error("not found: "+name+" from "+relative);
    return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
   }
   return from(name);
  },module,module.exports);return module.exports;
 };
 return load;
}
let calls=[],sent=[];
/** One hospital: a queue, a visit, and what the record holds. */
function serve(over={}){
 calls=[];sent=[];pushed=[];
 const world={queue:[],visits:{},stage:"ACTIVE",critical:[],notes:[{id:"n1",status:"DRAFT"}],diagnoses:[{status:"ACTIVE",certainty:"CONFIRMED"}],lab:[],...over};
 noteState={phase:"saved",noteId:"n1",created:true,dirty:false,secondReview:false,fields:{}};
 let revision=4;
 globalThis.fetch=async(input,init={})=>{
  const p=String(input?.url??input).replace("https://hospital.test",""),method=init.method??"GET",body=init.body?JSON.parse(init.body):null;
  let s=200,r={items:[]};if(method==="POST")sent.push({p,body,key:new Headers(init.headers).get("Idempotency-Key")});
  const own=world.route?.(p,method,body);
  if(method==="POST")calls.push((body?.action??body?.operation??p.split("/").at(-1)));
  if(/consultation\/queue\/[^?]+$/.test(p)&&method==="POST"){const row=world.queue[0];row.state=body.action==="START"?"IN_CONSULTATION":"COMPLETED";row.revision++;r={entryId:row.entryId,state:row.state,revision:row.revision,encounterId:V,replay:false};}
  else if(/scope=mine/.test(p))r={entries:world.queue.filter(e=>e.state==="IN_CONSULTATION"),assignedPoints:1,hidden:0,truncated:false};
  else if(/consultation\/queue/.test(p)){if(world.queueDown){s=503;r={};}else r={entries:world.queue.filter(e=>e.state!=="COMPLETED"),assignedPoints:1,hidden:0,truncated:false};}
  else if(/\/provision$/.test(p)){const [,patient,encounter]=p.match(/longitudinal\/([^/]+)\/([^/]+)/);r={provisioned:true,patientId:patient,encounterId:encounter};}
  else if(/(encounter|adt)-commands$/.test(p)){if(body.expectedRevision!==revision){s=409;r={};}else{revision++;if(body.operation==="encounter.activate")world.stage="ACTIVE";if(body.operation==="encounter.request_admission")world.admission=true;r={revision};}}
  else if(/\/summary$/.test(p)&&/longitudinal/.test(p)){const [,patient,encounter]=p.match(/longitudinal\/([^/]+)\/([^/]+)/);r={patientId:patient,encounterId:encounter,data:{revision,stage:world.stage,admissionRequested:!!world.admission}};}
  else if(own?.refuse){s=own.refuse;r={code:own.code};}
  else if(own!==undefined){if(typeof own==="number"){s=own;r={error:"refused"};}else r=own;}
  else if(/beds\/proxy\/occupancy/.test(p))r={wards:[{wardId:T,ward:"MED",name:"Medicine",free:2,occupied:0}]};
  else if(/critical\/open/.test(p))r={notifications:world.critical};
  else if(/note-index/.test(p))r={data:{notes:world.notes}};
  else if(/lineage/.test(p))r={diagnoses:world.diagnoses};
  else if(/lab\/proxy\/patients/.test(p)){if(world.labDown){s=503;r={};}else r={orders:world.lab};}
  else if(/registry\/proxy\/names/.test(p))r={items:decodeURIComponent(p.split("ids=")[1]).split(",").map(v=>({patientId:v,legalName:"Synthetic One",administrativeSex:"female"}))};
  return new Response(JSON.stringify(r),{status:s,headers:{"content-type":"application/json","X-Referral-Scope":"a".repeat(64)}});
 };
 return world;
}
const ticket=over=>({entryId:T,patientId:P,encounterId:V,state:"WAITING",revision:1,queuedAt:"2026-12-24T08:00:00Z",startedAt:null,startedBy:null,triageCaseId:null,pointNameEn:"Room A",pointNameFr:"Salle A",...over});
const wait=(ms=150)=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
async function show(node){
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>page.render(node));await wait();
 return {host,button:w=>[...host.querySelectorAll("button")].find(b=>b.textContent.trim()===w),close:async()=>{await act(async()=>page.unmount());host.remove();}};
}
const press=async b=>{assert.ok(b,"the button is there");assert.equal(b.disabled,false);await act(async()=>b.click());await wait();};
/** The real queue, with the person who is signed in given to it. */
const queueOf=me=>{stubs["/CurrentStaff"]={useCurrentStaff:()=>me};try{return loader(true)("apps/web/components/triage/ConsultationQueue.tsx");}finally{delete stubs["/CurrentStaff"];}};
const {EncounterOverview}=loader(true)("apps/web/components/encounters/EncounterOverview.tsx");
const consult=async()=>{dom.window.history.replaceState(null,"","/workforce/consultation?do=consult");handed={patient:P,encounter:"",note:""};return show(h(EncounterOverview,{screen:"M05-S01"}));};

test("Consult on a row starts that patient's ticket and opens the chart: no list, no second press, nothing left in the address",async()=>{
 serve({queue:[ticket()]});const page=await consult();
 assert.deepEqual(calls,["START"]);
 assert.equal(page.host.querySelector("[data-chart]")?.getAttribute("data-chart"),V);
 assert.equal(page.host.querySelector("[data-list]"),null);assert.equal(dom.window.location.search,"");
 await page.close();
});
test("while the visit is being opened its chart is asked for but not shown; a refusal takes it away",async()=>{
 for(const status of [200,403]){
  serve({queue:[ticket({state:"IN_CONSULTATION"})]});
  let release;const held=new Promise(go=>{release=go;}),real=globalThis.fetch;
  globalThis.fetch=async(input,init)=>{if(/longitudinal\/.*\/summary$/.test(String(input?.url??input))){await held;if(status!==200)return new Response("{}",{status});}return real(input,init);};
  const page=await consult(),chart=()=>page.host.querySelector("[data-chart]");
  assert.ok(chart(),"it reads already");assert.ok(chart().closest("[hidden]"),"nothing of it is shown before the visit is confirmed");
  assert.ok(page.host.querySelector("[data-visit-status=loading]").textContent,"the page says that it is opening");
  release();await wait();
  if(status===200)assert.equal(chart().closest("[hidden]"),null);else assert.equal(chart(),null);
  await page.close();
 }
});
test("a queue that could not be read still opens the patient, and creates nothing",async()=>{
 serve({queueDown:true});const page=await consult();
 assert.deepEqual(calls,[]);assert.ok(page.host.querySelector("[data-picker]"));
 await page.close();
});
const said=page=>page.host.querySelector("[data-consult-problem]");
test("a start that is refused is said with Try again; pressing it starts the consultation",async()=>{
 const world=serve({queue:[ticket()]}),real=globalThis.fetch;let refuse=true;
 globalThis.fetch=async(u,init)=>refuse&&init?.method==="POST"&&/consultation\/queue\//.test(String(u))?new Response(JSON.stringify({code:"stale_revision"}),{status:409,headers:{"content-type":"application/json"}}):real(u,init);
 const page=await consult();
 assert.equal(said(page)?.getAttribute("data-consult-problem"),"not-started");assert.match(said(page).textContent,/was not started/);assert.equal(world.queue[0].state,"WAITING");
 refuse=false;await press(said(page).querySelector("button"));
 assert.deepEqual(calls,["START"]);assert.equal(said(page),null);assert.equal(page.host.querySelector("[data-chart]")?.getAttribute("data-chart"),V);
 await page.close();
});
test("a start that was recorded although its answer was lost opens as started, without a second start",async()=>{
 const world=serve({queue:[ticket()]}),real=globalThis.fetch;
 globalThis.fetch=async(u,init)=>{if(init?.method==="POST"&&/consultation\/queue\//.test(String(u))){if(world.queue[0].state==="WAITING")await real(u,init);return new Response("{}",{status:503});}return real(u,init);};
 const page=await consult();
 assert.deepEqual(calls,["START"]);assert.equal(said(page),null);assert.equal(page.host.querySelector("[data-chart]")?.getAttribute("data-chart"),V);
 calls=[];await press(page.button("Sign and finish"));assert.deepEqual(calls,["SIGN"],"finishing is offered for this ticket (its answer is lost too)");
 await page.close();
});
test("a queue that could not be read is said, and nothing was started",async()=>{
 serve({queueDown:true});const page=await consult();
 assert.equal(said(page)?.getAttribute("data-consult-problem"),"unread");assert.deepEqual(calls,[]);
 await page.close();
});
test("Sign and finish is one press when the record holds nothing to decide",async()=>{
 serve({queue:[ticket()]});const page=await consult();calls=[];
 await press(page.button("Sign and finish"));await wait();
 assert.deepEqual(calls,["SIGN","COMPLETE"]);assert.equal(pushed.length,1);assert.equal(page.host.querySelector("[data-finish-gates]"),null);
 await page.close();
});
test("Sign and finish works for a consultation the queue no longer lists; missing from a shortened list it is never called closed",async()=>{
 const json=r=>new Response(JSON.stringify(r),{status:200,headers:{"content-type":"application/json"}});
 const other=ticket({entryId:V,patientId:T,state:"IN_CONSULTATION"});
 for(const held of [true,false]){
  const world=serve({queue:[ticket()]}),page=await consult();calls=[];
  // The doctor left the point, so the queue does not list the ticket; the doctor's own list does, or is itself shortened.
  const rest=globalThis.fetch;globalThis.fetch=async(input,init={})=>{const p=String(input?.url??input);
   if((init.method??"GET")==="GET"&&/consultation\/queue($|\?)/.test(p))return /scope=mine/.test(p)?json({entries:held?[other,...world.queue]:[other],assignedPoints:0,hidden:0,truncated:true}):json({entries:[],assignedPoints:0,hidden:0,truncated:false});
   return rest(input,init);};
  await press(page.button("Sign and finish"));await wait();
  assert.deepEqual(calls,held?["SIGN","COMPLETE"]:["SIGN"]);assert.equal(pushed.length,held?1:0);
  if(!held)assert.ok(page.button("Sign and finish")||page.button("Finish"),"the doctor can press again: "+page.host.textContent.slice(0,400));
  await page.close();
 }
});
test("a critical result, an unread list or a missing diagnosis opens one list with one button; the critical tick stays required",async()=>{
 for(const [world,needsTick] of [[{critical:[{patientId:P,resultId:V,status:"OPEN",analyteCode:"K",value:"6.9"}]},true],[{labDown:true},false],[{diagnoses:[]},false]]){
  serve({queue:[ticket()],...world});const page=await consult();calls=[];
  await press(page.button("Sign and finish"));
  assert.deepEqual(calls,[],"nothing is signed or finished yet");
  const list=page.host.querySelector("[data-finish-gates]");assert.ok(list);
  const finish=()=>[...list.querySelectorAll("button")].find(b=>b.textContent.trim()==="Sign and finish");
  assert.equal(finish().disabled,needsTick);
  if(needsTick)await press(list.querySelector("[data-critical-seen]"));
  await press(finish());await wait();
  assert.deepEqual(calls,["SIGN","COMPLETE"]);
  await page.close();
 }
});
test("Consult next patient on the Consultations page starts the first waiting patient in one press",async()=>{
 serve({queue:[ticket()]});let opened=null;
 const {ConsultationsPage}=loader(false)("apps/web/components/encounters/ConsultationsPage.tsx");
 const page=await show(h(ConsultationsPage,{lang:"en",own:[],ownPhase:"ready",onResume:e=>{opened=e;},queueHref:"/q"}));
 await press(page.button("Consult next patient"));
 assert.deepEqual(calls,["START"]);assert.equal(opened?.patientId,P);assert.equal(opened?.encounterId,V);
 await page.close();
});
/** The same rule as "Consult" on a row: the answer is lost, the service holds the start, and the consultation opens by itself. */
test("Consult next patient on the Consultations page: a lost answer opens the consultation that was started",async()=>{
 serve({queue:[ticket()]});const served=globalThis.fetch;let started=false,opened=null;
 globalThis.fetch=async(input,init={})=>{const p=String(input?.url??input);
  if(/consultation\/queue\/[^?]+$/.test(p)&&init.method==="POST"){started=true;return new Response("{}",{status:503});}
  if(/scope=mine-in-consultation/.test(p))return new Response(JSON.stringify({entries:started?[ticket({state:"IN_CONSULTATION",startedAt:"2026-12-24T08:10:00Z"})]:[],truncated:false}),{status:200,headers:{"content-type":"application/json"}});
  return served(input,init);};
 const {ConsultationsPage}=loader(false)("apps/web/components/encounters/ConsultationsPage.tsx");
 const page=await show(h(ConsultationsPage,{lang:"en",own:[],ownPhase:"ready",onResume:e=>{opened=e;},queueHref:"/q"}));
 await press(page.button("Consult next patient"));await wait(300);
 assert.equal(started,true);assert.equal(opened?.patientId,P);assert.equal(opened?.encounterId,V);
 await page.close();
 // Every start of the consultation pages goes through the one helper.
 for(const f of ["ConsultationsPage","EncounterOverview"]){const s=readFileSync(path.join(root,"apps/web/components/encounters/"+f+".tsx"),"utf8");assert.match(s,/consultTicket\(/);assert.doesNotMatch(s,/startConsultation\(/);}
});
test("Admit is a form over the consultation: a reason and one press; without a reason nothing is sent",async()=>{
 serve();const {AdmitDrawer}=loader(false)("apps/web/components/encounters/AdmitDrawer.tsx");
 const page=await show(h(AdmitDrawer,{patient:P,encounter:V,name:"Synthetic One",lang:"en",onClose(){}}));
 const all=()=>[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Request admission");
 await press(all());assert.deepEqual(calls,[]);assert.match(document.body.textContent,/Write the reason first/);
 const field=document.querySelector("#cw-admit-why");
 await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(field,"Severe malaria");field.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
 await press(all());assert.deepEqual(calls,["encounter.request_admission",V]);assert.match(document.body.textContent,/Admission requested/);
 // The ward's list "Waiting for a bed" shows only a request that came with its reason.
 assert.match(sent[1].p,/admission-request\//);assert.equal(sent[1].body.reason,"Severe malaria");assert.equal(sent[1].body.patientId,P);
 await page.close();
});
test("Admit: when the ward could not be told, the next press sends only that message, never a second admission",async()=>{
 let down=true;serve({route:p=>/admission-request\//.test(p)?(down?503:{revision:1}):undefined});
 const {AdmitDrawer}=loader(false)("apps/web/components/encounters/AdmitDrawer.tsx");
 const page=await show(h(AdmitDrawer,{patient:P,encounter:V,name:"Synthetic One",lang:"en",onClose(){}}));
 const ask=()=>[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Request admission"),field=document.querySelector("#cw-admit-why");
 await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(field,"Severe malaria");field.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
 await press(ask());assert.match(document.body.textContent,/the ward does not see it yet/);
 const first=sent.at(-1).body.commandId;down=false;await press(ask());
 assert.equal(calls.filter(c=>c==="encounter.request_admission").length,1);assert.equal(sent.at(-1).body.commandId,first);assert.match(document.body.textContent,/The ward gives the bed/);
 await page.close();
});
/** The form was closed (or the page reloaded) after the admission was recorded and before the ward had the reason: nobody would have given a bed. */
const waiting=(items,over={})=>({admission:true,route:(p,m)=>/proxy\/placement\//.test(p)?(over.bed??404):/proxy\/admission-requests$/.test(p)?items():/admission-request\//.test(p)&&m==="POST"?(over.post?.()??{revision:1}):undefined});
test("Admit opened again: a ward that was not told is said, and one press sends only that message",async()=>{
 const {AdmitDrawer}=loader(false)("apps/web/components/encounters/AdmitDrawer.tsx"),open=()=>show(h(AdmitDrawer,{patient:P,encounter:V,name:"Synthetic One",lang:"en",onClose(){}}));
 // Not on the list, or on it (waiting for approval) without its reason.
 for(const items of [[],[{encounterId:V,patientId:P,state:"AWAITING_APPROVAL",reason:null}]]){
  const list=[...items];let lose=true;serve(waiting(()=>({items:list,truncated:false}),{post:()=>{if(lose){lose=false;return 503;}list.splice(0,9,{encounterId:V,patientId:P,reason:"Severe malaria"});return {revision:1};}}));
  let page=await open();await wait();
  assert.match(document.body.textContent,/the ward was not told/);await type("#cw-admit-why","Severe malaria");
  await press(anyButton("Tell the ward"));const first=sent.at(-1).body.commandId;await press(anyButton("Tell the ward"));
  assert.equal(calls.includes("encounter.request_admission"),false,"never a second admission");assert.equal(sent.length,2);assert.equal(sent.at(-1).body.commandId,first,"the repeat is the same message");
  assert.match(document.body.textContent,/The ward gives the bed/);await page.close();
  sent.length=0;page=await open();await wait();assert.equal(anyButton("Tell the ward"),undefined);assert.match(document.body.textContent,/already requested/);await page.close();
 }
});
test("Admit opened again: a patient in a bed asks for nothing; a list that cannot be read is said and tried again, and nothing can be sent",async()=>{
 const {AdmitDrawer}=loader(false)("apps/web/components/encounters/AdmitDrawer.tsx"),open=()=>show(h(AdmitDrawer,{patient:P,encounter:V,name:"Synthetic One",lang:"en",onClose(){}}));
 serve(waiting(()=>({items:[],truncated:false}),{bed:{ward:"MED",bed:"1"}}));let page=await open();await wait();assert.equal(anyButton("Tell the ward"),undefined);assert.match(document.body.textContent,/already requested/);await page.close();
 let answer=503;serve(waiting(()=>answer));page=await open();await wait(1100)/* the read is asked once more first */;assert.match(document.body.textContent,/could not be read/);assert.equal(document.querySelector("#cw-admit-why"),null);
 answer={items:[],truncated:false};await press(anyButton("Try again"));await wait();assert.ok(anyButton("Tell the ward"));assert.equal(sent.length,0);await page.close();
});
test("Admissions page: the same request without its ward message is said, and the button sends only that message",async()=>{
 const load=loader(false),{AdmissionWorkbench}=load("apps/web/components/encounters/EncounterCommands.tsx"),{setEncounterContext}=load("apps/web/components/encounters/encounter-context.ts");
 serve(waiting(()=>({items:[],truncated:false})));
 const base=globalThis.fetch;globalThis.fetch=async(i,n)=>{const a=await base(i,n);if(!/longitudinal\/.*\/summary$/.test(String(i)))return a;const v=await a.json();return new Response(JSON.stringify({...v,data:{...v.data,admissionApproved:true,bedProposed:false,transferRequested:false,transferAccepted:false}}),{status:200});};
 setEncounterContext({patient:P,encounter:V});const page=await show(h(AdmissionWorkbench));await wait(400);
 assert.match(document.body.textContent,/the ward does not see it yet/);await type("#ad-reason","Severe malaria");
 await press(anyButton("Request admission"));await wait(300);
 assert.equal(calls.includes("encounter.request_admission"),false);assert.equal(sent.filter(x=>/admission-request\//.test(x.p)).length,1);assert.doesNotMatch(document.body.textContent,/the ward does not see it yet/);
 await page.close();
});
test("a planned visit is checked in and made active without two more presses",async()=>{
 serve({stage:"PLANNED"});const {openPlannedVisit}=loader(false)("apps/web/components/encounters/visit-commands.ts");let n=0;
 assert.equal(await openPlannedVisit(P,V,()=>"id"+n++),true);assert.deepEqual(calls,["encounter.checkin","encounter.activate"]);
});
test("the list of a coded value is found by its published name; two that fit, or none, are still asked",()=>{
 const units={systemUri:"urn:x:units",name:"Units"},often={systemUri:"urn:x:f",name:"Frequencies"},routes={systemUri:"urn:x:r",name:"Routes"},all=[units,often,routes];
 assert.equal(listFor(all,"unit"),units);assert.equal(listFor(all,"frequency"),often);assert.equal(listFor(all,"duration"),units);
 assert.equal(listFor([...all,{systemUri:"u2",name:"Lab units"}],"unit"),null);assert.equal(listFor([routes],"unit"),null);assert.equal(listFor(all,undefined),null);
});

// ---- the other tasks over the patient ----
test("the real chart file loads: a name declared twice stops here and not only in the build",()=>{
 assert.equal(typeof loader(false)("apps/web/components/consultation/ConsultationOverview.tsx").default,"function");
});
const real=loader(false),anyButton=w=>[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===w);
const type=async(selector,value)=>{const field=document.querySelector(selector);assert.ok(field,selector);
 const kind=field.tagName==="TEXTAREA"?"HTMLTextAreaElement":field.tagName==="SELECT"?"HTMLSelectElement":"HTMLInputElement";
 await act(async()=>{Object.getOwnPropertyDescriptor(dom.window[kind].prototype,"value").set.call(field,value);field.dispatchEvent(new dom.window.Event(field.tagName==="SELECT"?"change":"input",{bubbles:true}));});};
test("Follow-up: a day and a reason, one press; nothing is sent without the reason",async()=>{
 serve({route:(p,m)=>/follow-ups$/.test(p)&&m==="POST"?{followUpId:V}:undefined});
 const {FollowUpDrawer}=real("apps/web/components/encounters/FollowUpDrawer.tsx");
 const page=await show(h(FollowUpDrawer,{patient:P,encounter:V,name:"Synthetic One",lang:"en",onClose(){}}));
 await press(anyButton("In 1 week"));await press(anyButton("Save follow-up"));assert.equal(sent.length,0);
 await type("#cw-fu-why","Check blood pressure");await press(anyButton("Save follow-up"));
 assert.equal(sent.length,1);assert.deepEqual(sent[0].body,{patientRef:P,dueOn:"2026-12-31",reason:"Check blood pressure",contactPhone:null,waitlistId:null});
 assert.match(document.body.textContent,/Follow-up saved for/);await page.close();
});
const H="d0000000-0000-4000-8000-000000000001",N="e0000000-0000-4000-8000-000000000001",R="f0000000-0000-4000-8000-000000000001";
/** The referral service: `here` = the other hospital uses Medicuria; `second` = the hospital asks another person to authorise; `lose` = the answer of the sending is lost that many times. */
const referrals=({second=false,lose=0,here=true,notes=[{id:N,title:"Visit",status:"SIGNED",confidential:false}]}={})=>({notes,route:(p,m)=>{
 if(!/\/api\/referrals\/proxy\//.test(p))return undefined;
 if(/register-settings/.test(p))return {settings:[{key:"referral_second_person",value:second}]};
 if(/hospitals/.test(p))return [{hospitalId:H,name:"District Hospital",town:"",phone:here?"":"+237 600 00 00 01",active:true,version:1,onMedicuria:here}];
 if(m==="POST"){if(/\/send$/.test(p)&&lose-->0)return 503;return {id:R,version:2};}
 return {items:[],nextCursor:null};}});
async function referral(extra){
 const {ReferDrawer}=real("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx");
 const page=await show(h(ReferDrawer,{start:{patient:P,encounter:V,name:"Synthetic One",...extra},lang:"en",onClose(){}}));await wait(300);
 assert.equal(document.querySelector("#rp-patient"),null,"the patient is not asked for again");assert.equal(document.querySelector("#rp-visit"),null,"nor the visit");
 await type("#rp-to",H);await type("#rp-reason",document.querySelector("#rp-reason").options[1].value);await press(anyButton("In 3 days"));
 return page;
}
const steps=()=>sent.filter(x=>/referrals/.test(x.p)).map(x=>x.p.split("/").slice(4).join("/").replace(R,"R"));
test("Refer: one press creates, authorises and sends, with the signed note already chosen",async()=>{
 serve(referrals());const page=await referral();
 await press(anyButton("Sign and send referral"));await wait(300);
 assert.deepEqual(steps(),["create","action/R/authorize","action/R/send"]);
 assert.deepEqual(sent.find(x=>/create$/.test(x.p)).body.summary,{encounterId:V,noteId:N});
 assert.match(document.body.textContent,/Referral signed and sent\./);await page.close();
});
test("Refer: a hospital that does not use Medicuria receives nothing by itself: the page says so, gives its telephone, and the letter opens",async()=>{
 serve(referrals({here:false}));const page=await referral();
 await press(anyButton("Sign and send referral"));await wait(500);
 assert.deepEqual(steps(),["create","action/R/authorize","action/R/send"]);
 assert.match(document.body.textContent,/District Hospital receives nothing by itself: print the letter and telephone the hospital \(\+237 600 00 00 01\)/);
 assert.doesNotMatch(document.body.textContent,/Referral signed and sent\./);
 assert.match(document.body.textContent,/Referral letter/,"the letter is open");assert.ok(anyButton("Print letter"),"and can be opened again");
 await page.close();
});
test("Refer: with only the doctor's draft the button says it signs the note, and signs it first; no signature, nothing sent",async()=>{
 serve(referrals({notes:[{id:N,title:"Visit",status:"DRAFT",confidential:false}]}));let answer=null;
 const page=await referral({signNote:async()=>answer});
 await press(anyButton("Sign note and send referral"));assert.deepEqual(steps(),[]);assert.match(document.body.textContent,/Your note was not signed/);
 answer=N;await press(anyButton("Sign note and send referral"));await wait(300);
 assert.deepEqual(steps(),["create","action/R/authorize","action/R/send"]);await page.close();
});
test("Refer: where the hospital asks for a second person the referral is prepared, not sent, and the form says so",async()=>{
 serve(referrals({second:true}));const page=await referral();
 await press(anyButton("Sign and send referral"));await wait(300);
 assert.deepEqual(steps(),["create"]);assert.match(document.body.textContent,/another person to authorise it before it leaves/);await page.close();
});
test("Refer: a lost answer keeps the form open; pressing again repeats only the sending, and writes no second referral",async()=>{
 serve(referrals({lose:1}));const page=await referral();
 await press(anyButton("Sign and send referral"));await wait(300);
 assert.match(document.body.textContent,/saved but not sent yet/);
 await press(anyButton("Sign and send referral"));await wait(300);
 assert.deepEqual(steps(),["create","action/R/authorize","action/R/send","action/R/send"]);
 const sends=sent.filter(x=>/send$/.test(x.p));assert.equal(sends[0].key,sends[1].key,"the repeated sending carries the same key");
 assert.match(document.body.textContent,/Referral signed and sent\./);await page.close();
});
test("Allergy: the substance and one press record it for this patient; an empty form sends nothing",async()=>{
 serve({route:(p,m)=>/allergies\/proxy\/summary/.test(p)?{patientId:P,assessmentState:"NOT_ASSESSED",entries:[]}:/allergies/.test(p)&&m==="POST"?{}:/code-systems/.test(p)?403:undefined});
 const {AllergyDrawer}=real("apps/web/components/allergies/AllergyDrawer.tsx");
 const page=await show(h(AllergyDrawer,{patient:P,encounter:V,name:"Synthetic One",lang:"en",onClose(){}}));
 const save=()=>[...document.querySelectorAll("button")].find(b=>/^Record (an )?allergy/i.test(b.textContent.trim()));
 await press(save());assert.equal(sent.length,0);
 // The lists may not be read here: the words are asked at once, and never a system or a code.
 assert.equal(document.querySelector("#cw-al-sub-sys,#cw-al-sub-code"),null);
 await type("#cw-al-sub-text","Penicillin");
 // A reaction is chosen by name; one in words needs its words before it is sent.
 await type("#cw-al-react","RASH");await type("#cw-al-react-v0","severe");await type("#cw-al-react","OTHER");await press(save());assert.equal(sent.length,0);
 await type("#cw-al-react-w1","Red eyes");await press(save());
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].body.reactions,[{system:"urn:medicuria:allergy-reactions",code:"RASH",display:"Skin rash",severity:"severe"},{system:"urn:medicuria:allergy-reactions",code:"OTHER",display:"Red eyes"}]);assert.match(sent[0].p,new RegExp("record/"+P));assert.equal(sent[0].body.substance.text,"Penicillin");assert.match(sent[0].body.commandId,/^[0-9a-f-]{36}$/);
 await page.close();
});
test("Discharge: the plan opens with the medicines filled in; saved, the same panel goes on with the authorisation",async()=>{
 const world=serve({route:(p,m,b)=>{if(m==="POST"&&b?.operation==="encounter.submit_discharge_plan")world.planned=true;return undefined;}});
 const base=globalThis.fetch;globalThis.fetch=async(i,n)=>{const a=await base(i,n);if(/adt-commands/.test(String(i))&&JSON.parse(n.body).operation==="encounter.submit_discharge_plan")world.stage="DISCHARGE_PLANNED";return a;};
 const {DischargeDrawer}=real("apps/web/components/encounters/DischargeDrawer.tsx");
 const page=await show(h(DischargeDrawer,{patient:P,encounter:V,name:"Synthetic One",medicines:"Paracetamol 500 mg",lang:"en",onClose(){}}));await wait();
 assert.equal(document.querySelector("#adt-patient"),null);assert.equal(document.querySelector("#dp-meds").value,"Paracetamol 500 mg");
 await press(anyButton("Save plan"));await wait(300);
 assert.deepEqual(calls,["encounter.submit_discharge_plan"]);assert.ok(document.querySelector("#da-summary"));assert.ok(anyButton("Authorise discharge"));
 await page.close();
});
const G="b1000000-0000-4000-8000-000000000001";
const ordering=over=>({route:(p,m)=>{
 if(/encounter-worklist-patient/.test(p))return {items:[{encounterId:V,patientId:P,stage:"ACTIVE",revision:1,startedAt:"2026-12-24T08:00:00Z"},{encounterId:H,patientId:P,stage:"COMPLETED",revision:1}]};
 if(/config\/TEST/.test(p))return {versions:[{testCode:"GLU",display:"Glucose",status:"ACTIVE",requiredAnalytes:["G"]},{testCode:"HB",display:"Haemoglobin",status:"ACTIVE",requiredAnalytes:["H"]}]};
 if(/lab\/proxy\/orders\//.test(p))return {orderId:G,patientId:P,tests:["GLU","OLD"]};
 if(/placement/.test(p))return 404;
 if(/allergies\/proxy\/summary/.test(p))return {patientId:P,assessmentState:"NO_KNOWN_ALLERGIES",entries:[]};
 return m==="POST"&&/lab\/proxy\/orders$/.test(p)?{id:R}:undefined;},...over});
test("Order again (laboratory): the form opens on the open visit with the earlier tests ticked; a test no longer offered is said, not sent",async()=>{
 serve(ordering());const {OrderForPatient}=real("apps/web/components/dashboards/doctor/drawn/OrderForPatient.tsx");let said="";
 const page=await show(h(OrderForPatient,{lang:"en",kind:"lab",patient:P,orderId:G,onClose(){},onSent(m){said=m;}}));await wait(400);
 assert.equal(document.querySelectorAll(".cvw-check-card-on").length,1);assert.match(document.body.textContent,/no longer offered/);
 await press(anyButton("Send requests (1)"));
 const order=sent.find(x=>/orders$/.test(x.p));assert.deepEqual(order.body.tests,["GLU"]);assert.equal(order.body.encounterId,V);assert.ok(said);
 await page.close();
});
test("New order without a patient asks for the patient; without an open visit nothing can be ordered and Consult is offered",async()=>{
 serve(ordering());const {OrderForPatient}=real("apps/web/components/dashboards/doctor/drawn/OrderForPatient.tsx");
 const empty=await show(h(OrderForPatient,{lang:"en",onClose(){},onSent(){}}));
 assert.ok(document.querySelector("[id^=no-patient]"));assert.equal(document.querySelector("[data-clinical-drawer]"),null);await empty.close();
 serve({route:p=>/encounter-worklist-patient/.test(p)?{items:[]}:undefined});
 const none=await show(h(OrderForPatient,{lang:"en",patient:P,kind:"rx",orderId:G,onClose(){},onSent(){}}));await wait(300);
 assert.match(document.body.textContent,/no open visit/);assert.equal(document.querySelector("[data-clinical-drawer]"),null);await none.close();
});
/** The prescribing form of the consultation, filled from an earlier prescription, for a patient without allergies at a hospital without an interaction stop. */
async function prescribing(answer){
 const coded=(system,code)=>({system,code}),amount=(value,unitCode)=>({value,unitSystem:"urn:x:units",unitCode});let drafts=0;
 serve({route:(p,m)=>{
  if(/allergyCheck/.test(p))return {patientId:P,allergies:[],confirmationRequired:false,allergyListDigest:null,allergyStatus:"NO_KNOWN_ALLERGIES"};
  if(/interactionList/.test(p))return {status:"ACTIVE"};
  if(/interactionScreen/.test(p))return {blocked:false};
  if(/entryRoutes/.test(p))return {entryRoute:"ORAL",choices:[coded("urn:x:r","ORAL")]};
  if(/formulary\?/.test(p))return {items:[{id:H,versionNo:3,formulation:"tablet"}]};
  if(/medication\/proxy\/draft$/.test(p)&&m==="POST"){drafts++;return {orderId:R,status:"DRAFT"};}
  if(/medication\/proxy\/authorize/.test(p)&&m==="POST")return answer?.()??{orderId:R,status:"AUTHORIZED"};
  if(/medication\/proxy\/detail/.test(p))return {orderId:R,status:"DRAFT",version:1,currentRevision:1,formularyEntryId:H,medicationDisplay:"Paracetamol 500 mg",dose:amount("500","MG"),
   route:coded("urn:x:r","ORAL"),frequency:coded("urn:x:f","TDS"),dispenseQuantity:amount("9","UNIT"),indicationText:"Fever"};
  return undefined;}});
 const {ConsultationDrawers}=real("apps/web/components/consultation/ConsultationDrawers.tsx"),nop=()=>{},again={orderId:G,turn:1};
 const patient={patientId:P,encounterId:V,name:"Synthetic One",dob:null,age:30,sex:"Female",wardBed:"Outpatient",allergies:[],allergyGap:null,activeDx:[]};
 const page=await show(h(ConsultationDrawers,{note:{state:noteState},kind:"rx",locale:"en",patient,again,onClose:nop,onNoteSaved:nop,onDxSaved:nop,onRxSaved:nop,onLabSaved:nop,onImgSaved:nop}));await wait(400);
 return {page,drafts:()=>drafts,send:async()=>{await press(anyButton("Prescribe and send to pharmacy"));await wait(400);}};
}
test("Prescribe: a second press after the medicine was sent makes no second prescription, and the form is ready for the next medicine",async()=>{
 const {page,drafts,send}=await prescribing();
 await send();assert.equal(drafts(),1);assert.match(document.body.textContent,/Prescription sent to the pharmacy\./);
 await send();assert.equal(drafts(),1,"one press, one prescription");
 assert.equal(document.querySelectorAll("[data-rx-chosen]").length,0,"the medicine that was sent is no longer chosen");await page.close();
});
test("Prescribe: refused by the service, the form keeps what was written and the next press goes on with the same prescription",async()=>{
 let first=true;const {page,drafts,send}=await prescribing(()=>{if(first){first=false;return 503;}return undefined;});
 await send();assert.ok(document.querySelector("[data-rx-chosen]"),"nothing written is lost");
 await send();assert.equal(drafts(),1);assert.match(document.body.textContent,/Prescription sent to the pharmacy\./);await page.close();
});
/** A hospital service that holds a prescription because an allergy is written in words, as MedicationJdbc.sign does; it keeps what was signed. */
async function stopped({reasons=["BENEFIT_OUTWEIGHS_RISK","TOLERATED_BEFORE"],matches=[],locale="en",lose=false,right=true}={}){
 const coded=(system,code)=>({system,code}),amount=(value,unitCode)=>({value,unitSystem:"urn:x:units",unitCode}),D="d".repeat(64);
 const kept={drafts:0,signed:null,assessed:false,refusals:0};
 serve({route:(p,m,b)=>{
  if(/allergyCheck/.test(p))return {patientId:P,allergies:[{allergyId:H,version:1,substance:"Latex gloves and catheters",type:"ALLERGY",criticality:"HIGH",verificationStatus:"UNCONFIRMED"}],confirmationRequired:true,allergyListDigest:D,allergyStatus:"RECORDED"};
  if(/interactionList/.test(p))return {status:"ACTIVE"};
  if(/interactionScreen/.test(p))return {blocked:false,overrideRequired:false,acknowledgementRequired:false,overrideReasonCodes:[],ruleOverrideReasonCodes:reasons};
  if(/entryRoutes/.test(p))return {entryRoute:"ORAL",choices:[coded("urn:x:r","ORAL")]};
  if(/formulary\?/.test(p))return {items:[{id:H,versionNo:3,formulation:"tablet"}]};
  if(/medication\/proxy\/draft$/.test(p)&&m==="POST"){kept.drafts++;return {orderId:R,status:"DRAFT"};}
  if(/medication\/proxy\/assess/.test(p)&&m==="POST"){kept.assessed=true;return {outcome:"REVIEW_REQUIRED",unknownInputs:[],doctorMayProceed:false};}
  if(/medication\/proxy\/authorize/.test(p)&&m==="POST"){
   if(!b.overrideReasonCode){kept.refusals++;return {refuse:409,code:"review_required"};}
   if(!right)return {refuse:403,code:"forbidden"};
   if(!reasons.includes(b.overrideReasonCode))return {refuse:409,code:"override_not_permitted"};
   kept.signed=b;return lose?503:{orderId:R,status:"AUTHORIZED"};}
  if(/medication\/proxy\/detail/.test(p))return {orderId:R,status:kept.signed?"AUTHORIZED":"DRAFT",version:1,currentRevision:1,formularyEntryId:H,medicationDisplay:"Paracetamol 500 mg",dose:amount("500","MG"),
   route:coded("urn:x:r","ORAL"),frequency:coded("urn:x:f","TDS"),dispenseQuantity:amount("9","UNIT"),indicationText:"Fever",allergyMatches:matches,allergyMatchReasonRequired:matches.length>0,
   assessments:kept.assessed?[{outcome:"REVIEW_REQUIRED",findings:[{code:"UNCODED_ALLERGY_NOT_EVALUATED",severity:"WARNING",detailRef:"m07:allergy-list"}]}]:[]};
  return undefined;}});
 const {ConsultationDrawers}=real("apps/web/components/consultation/ConsultationDrawers.tsx"),nop=()=>{},again={orderId:G,turn:1};
 const patient={patientId:P,encounterId:V,name:"Synthetic One",dob:null,age:30,sex:"Female",wardBed:"Outpatient",allergies:["Latex gloves and catheters"],allergyGap:null,activeDx:[]};
 const page=await show(h(ConsultationDrawers,{note:{state:noteState},kind:"rx",locale,patient,again,onClose:nop,onNoteSaved:nop,onDxSaved:nop,onRxSaved:nop,onLabSaved:nop,onImgSaved:nop}));await wait(400);
 await act(async()=>document.querySelector("#cvw-rx-al-read").click());
 return {page,kept,ask:()=>document.querySelector("#cvw-rx-stop"),send:async()=>{await press(anyButton(locale==="fr"?"Prescrire et envoyer à la pharmacie":"Prescribe and send to pharmacy"));await wait(400);}};
}
test("Prescribe with an allergy written in words: the form asks for the hospital's reason, the next press signs the same prescription with it",async()=>{
 const {page,kept,ask,send}=await stopped();
 assert.equal(ask(),null,"nothing is asked before the service asks");await send();
 assert.equal(kept.signed,null);assert.ok(ask(),"the reason is asked in the form");assert.equal(ask().value,"","no reason is chosen for the doctor");assert.equal(document.activeElement,ask(),"the question is in view");
 assert.deepEqual([...ask().options].map(o=>o.textContent),["Choose a reason","The benefit outweighs the risk","Tolerated before"]);
 assert.match(document.querySelector("[data-stop-reason]").textContent,/written in words.*Recorded allergies: Latex gloves and catheters\./);assert.ok(document.querySelector("#cvw-rx-al-read").checked,"what was ticked stays");
 await send();assert.equal(kept.refusals,1,"without a reason nothing is sent again");assert.equal(kept.signed,null);
 await type("#cvw-rx-stop","TOLERATED_BEFORE");await send();
 assert.equal(kept.signed.overrideReasonCode,"TOLERATED_BEFORE");assert.equal(kept.signed.allergiesReadDigest,"d".repeat(64));assert.equal(kept.drafts,1,"one prescription");
 assert.match(document.body.textContent,/Prescription sent to the pharmacy\./);assert.equal(ask(),null);await page.close();
});
test("Prescribe with a matching allergy too: its own written reason is asked first and both reach the service",async()=>{
 const {page,kept,ask,send}=await stopped({matches:[{allergyId:H,substance:"Paracetamol",kind:"SAME_SUBSTANCE",family:null}]});
 await send();assert.ok(document.querySelector("#cvw-rx-match"));assert.equal(ask(),null);assert.equal(kept.refusals,0);
 await type("#cvw-rx-match","Taken before without harm");await send();assert.ok(ask());assert.equal(document.querySelector("#cvw-rx-match").value,"Taken before without harm");
 await type("#cvw-rx-stop","BENEFIT_OUTWEIGHS_RISK");await send();
 assert.equal(kept.signed.allergyMatchReason,"Taken before without harm");assert.equal(kept.signed.overrideReasonCode,"BENEFIT_OUTWEIGHS_RISK");assert.equal(kept.drafts,1);await page.close();
});
test("Prescribe: the answer to the signature is lost, the service holds it, and no second prescription is written",async()=>{
 const {page,kept,send}=await stopped({lose:true});
 await send();await type("#cvw-rx-stop","TOLERATED_BEFORE");await send();
 assert.match(document.body.textContent,/Prescription sent to the pharmacy\./);await send();assert.equal(kept.drafts,1);await page.close();
});
test("Prescribe: a reason given for one prescription is not carried to a changed one",async()=>{
 const {page,kept,ask,send}=await stopped();
 await send();await type("#cvw-rx-stop","TOLERATED_BEFORE");
 const dose=[...document.querySelectorAll(".cvw-form input")].find(i=>i.value==="500");dose.id="the-dose";await type("#the-dose","1000");await send();
 assert.equal(kept.signed,null,"asked again");assert.equal(ask().value,"");await page.close();
});
test("Prescribe: with an empty list the form says who fills it in, in both languages; without the right it says so",async()=>{
 for(const [locale,words] of [["en",/list of reasons is still empty\. Ask the pharmacist.*head pharmacist to approve/],["fr",/liste des motifs de l’hôpital est encore vide\. Demandez au pharmacien.*pharmacien responsable/]]){
  const {page,kept,ask,send}=await stopped({reasons:[],locale});await send();assert.equal(ask(),null);assert.equal(kept.signed,null);assert.match(document.body.textContent,words);await page.close();}
 const {page,kept,send}=await stopped({right:false});await send();await type("#cvw-rx-stop","TOLERATED_BEFORE");await send();
 assert.equal(kept.signed,null);assert.match(document.body.textContent,/your account may not go on past it/);await page.close();
 const fr=await stopped({locale:"fr"});await fr.send();assert.match(document.querySelector("[data-stop-reason]").textContent,/Un contrôle de sécurité demande votre motif.*en toutes lettres.*Allergies enregistrées : Latex gloves and catheters\..*Choisir un motif/);await fr.page.close();
});
/** Asking for blood, for a patient of one consultation. The same press after the answer must not order the blood again. */
test("Blood: a second press after the request was sent makes no second request; a refused request keeps what was written",async()=>{
 const asked=()=>sent.filter(x=>/blood-bank\/proxy\/requests$/.test(x.p)).length;let answer={requestId:R,status:"REQUESTED"};
 serve({route:(p,m)=>/blood-bank\/proxy\/requests$/.test(p)&&m==="POST"?answer:/open-reactions|proxy\/requests/.test(p)?[]:undefined});
 const {TransfusionRequestDrawer}=real("apps/web/components/dashboards/doctor/drawn/TransfusionRequestForm.tsx");
 const page=await show(h(TransfusionRequestDrawer,{lang:"en",patients:[{id:P,label:"Synthetic One"}],onClose(){}}));await wait(200);
 answer=409;await type("#txr-w","Severe anaemia");await press(anyButton("Send request"));
 assert.equal(asked(),1);assert.equal(document.querySelector("#txr-w").value,"Severe anaemia","a refusal loses nothing");
 answer={requestId:R,status:"REQUESTED"};await press(anyButton("Send request"));
 assert.equal(asked(),2);assert.match(document.body.textContent,/Sent to the blood bank\./);assert.equal(document.querySelector("#txr-w").value,"");
 await press(anyButton("Send request"));assert.equal(asked(),2,"one press, one request");assert.match(document.body.textContent,/write why it is needed/);
 await page.close();
});
/** The allergy form asks for the substance only: which list holds it is the system's work, and lists of units or routes are not offered. */
test("Allergy: one search over every list, medicines first; a miss goes on in the words already typed",async()=>{
 const list=(id,name)=>({id,name,systemUri:"urn:x:"+id,effectiveVersion:{id}});
 serve({route:p=>/code-systems/.test(p)?{items:[list("o","Foods"),list("m1","Hospital medicines, part 1"),list("m2","Hospital medicines, part 2"),list("u","Demo units"),list("r","Demo routes")]}
  :/concepts\?/.test(p)?{items:/q=Zz/.test(p)?[]:/systemId=m2/.test(p)?[{code:"7",displayEn:"Penicillin",displayFr:"Pénicilline"}]:/systemId=m1/.test(p)?[{code:"7",displayEn:"Aspirin",displayFr:null}]:/systemId=o/.test(p)?[{code:"1",displayEn:"Egg",displayFr:null}]:[{code:"MG",displayEn:"milligram",displayFr:null}]}:undefined});
 const {SubstancePicker}=real("apps/web/components/allergies/SubstancePicker.tsx");let got=null;
 const page=await show(h(SubstancePicker,{id:"al",lang:"en",value:{system:"",code:"",display:"",text:""},onChange:v=>{got=v;}}));await wait(500);
 assert.equal(document.querySelectorAll("input,select").length,1,"one field");
 const found=()=>[...document.querySelectorAll("[data-substance]")];
 assert.deepEqual(found().map(o=>o.textContent),["Aspirin","Penicillin","Egg"]);
 await press(found()[1]);
 assert.deepEqual(got,{system:"urn:x:m2",code:"7",display:"Penicillin",text:""},"the same code in two lists keeps its own list");
 await type("#al-q","Zzz");await wait(500);
 await press(anyButton("Not in the list: write “Zzz” in words"));assert.equal(got.text,"Zzz");assert.equal(got.code,"");await page.close();
});
/** An early warning score needs its readings: an empty form must not say that the patient is well. */
test("Vital signs: the score says what is missing, and an empty form never reads 0, low",()=>{
 const ui=readFileSync(path.join(root,"apps/web/components/observations/ObservationCapture.tsx"),"utf8");
 for(const reading of ["rr","spo2","sbp","hr","temp"])assert.ok(ui.includes("!vitals."+reading+"&&"),reading);
 assert.match(ui,/newsWord=!newsMissing\?null:liveScore\.total>0\?.*:"—"/);assert.match(ui,/newsWord!==null\?newsWord:<>\{liveScore\.total\}/);
});
/** The queue knew the patient but not the visit: with one active visit there is nothing to choose; several, or one that is not active, are still asked. */
test("a patient with one active visit opens on it; two visits, or one that is not active, are asked",async()=>{
 const row=(id,stage)=>({patientId:P,encounterId:id,stage,revision:1,startedAt:null,updatedAt:""});
 for(const [rows,opens] of [[[row(V,"ACTIVE"),row(T,"ACTIVE")],false],[[row(V,"PLANNED")],false],[[row(V,"ACTIVE")],true]]){
  serve({queueDown:true});const page=await consult();
  await act(async()=>picker.onVisitsLoaded(rows,true));await wait();
  assert.equal(page.host.querySelector("[data-chart]")?.getAttribute("data-chart")??null,opens?V:null);await page.close();
 }
});
/** Seen on 25 December: the service answered 503 after it had started the consultation, and the doctor had to look for the patient again. */
test("Consult: the answer is lost, but the queue says the patient is with this doctor: the consultation opens; with a colleague it does not",async()=>{
 const ME="d0000000-0000-4000-8000-000000000001";document.cookie="__Host-synq_ops_csrf=synthetic-session; Path=/; Secure";
 for(const [by,opens] of [[ME,true],["d0000000-0000-4000-8000-000000000002",false]]){
  serve();
  const served=globalThis.fetch;let started=false;
  const row=()=>ticket({state:started?"IN_CONSULTATION":"CALLED",startedBy:started?by:null,startedAt:started?"2026-12-24T08:10:00Z":null,pointId:T,source:"TRIAGE",emergency:false});
  globalThis.fetch=async(input,init={})=>{const p=String(input?.url??input);
   if(/consultation\/queue\/[^?]+$/.test(p)&&init.method==="POST"){started=true;return new Response("{}",{status:503});}
   if(/consultation\/queue($|\?)/.test(p)&&!/scope=/.test(p))return new Response(JSON.stringify({entries:[row()],assignedPoints:1,hidden:0,truncated:false}),{status:200,headers:{"content-type":"application/json"}});
   return served(input,init);};
  const {ConsultationQueue}=queueOf(ME);let went=0;const click=dom.window.HTMLAnchorElement.prototype.click;
  dom.window.HTMLAnchorElement.prototype.click=function(){went++;};
  const page=await show(h(ConsultationQueue,{lang:"en"}));await wait(300);
  const main=page.host.querySelector("tr[data-entry] button[data-main]");assert.ok(main,page.host.textContent.slice(0,300));
  await act(async()=>main.click());await wait(600);
  dom.window.HTMLAnchorElement.prototype.click=click;
  assert.equal(started,true);assert.equal(went>0,opens,by);await page.close();
 }
 document.cookie="__Host-synq_ops_csrf=; Path=/; Secure; Max-Age=0";
});
/** Runs `work` while a click on the hidden link to the consultation is counted instead of followed; gives back how often it was clicked. */
async function linkClicks(work){
 const proto=dom.window.HTMLAnchorElement.prototype,click=proto.click;let went=0;proto.click=function(){went++;};
 try{await work(()=>went);}finally{proto.click=click;}return went;
}
/** "Consult next patient" on My work: after a lost answer the second press used to start the NEXT patient. */
test("Consult next patient: a lost answer opens the consultation this doctor started; while it is unknown a second press repeats the same patient",async()=>{
 const ME="d0000000-0000-4000-8000-000000000001",T2="a0000000-0000-4000-8000-000000000002",P2="b0000000-0000-4000-8000-000000000002";
 document.cookie="__Host-synq_ops_csrf=synthetic-session; Path=/; Secure";
 stubs["/CurrentStaff"]={useCurrentStaff:()=>ME};let LargeActions,DOCTOR_TEXT;
 try{({LargeActions}=loader(true)("apps/web/components/dashboards/doctor/DoctorDashboard.tsx"));}finally{delete stubs["/CurrentStaff"];}
 ({DOCTOR_TEXT}=await import("../apps/web/lib/dashboards/doctor.mjs"));
 const first=ticket(),second=ticket({entryId:T2,patientId:P2,encounterId:null}),names={[P]:{name:"First SYNTHETIC",loading:false},[P2]:{name:"Second SYNTHETIC",loading:false}};
 const view=rows=>h(LargeActions,{lang:"en",t:DOCTOR_TEXT.en,statuses:{},data:{phases:{queue:"ready"},data:{queue:rows},names,queueNames:names,refresh(){}}});
 let list;const Home=()=>{const [rows,set]=React.useState([first,second]);list=set;return view(rows);};
 const button=page=>page.host.querySelector("button[data-doctor-attend]");
 const world=(readable,answers)=>{serve();const served=globalThis.fetch,posts=[];
  globalThis.fetch=async(input,init={})=>{const p=String(input?.url??input);
   if(/consultation\/queue\/[^?]+$/.test(p)&&init.method==="POST"){const body=JSON.parse(init.body);posts.push([p.split("/").at(-1),body.commandId]);
    return posts.length>answers?new Response(JSON.stringify({entryId:T,state:"IN_CONSULTATION",revision:2,encounterId:V,replay:true}),{status:200}):new Response("{}",{status:503});}
   if(/consultation\/queue$/.test(p))return readable()?new Response(JSON.stringify({entries:[{...first,state:"IN_CONSULTATION",startedBy:ME,revision:2},second]}),{status:200}):new Response("{}",{status:503});
   return served(input,init);};return posts;};
 // The start was recorded and the queue says so: the consultation opens by itself.
 let posts=world(()=>true,99),page=await show(h(Home));
 assert.equal(await linkClicks(async()=>{await press(button(page));await wait(300);}),1);assert.ok(posts.every(x=>x[0]===T));await page.close();
 // Nothing can be read: the list moves on to the second patient, but the button stays with the first and repeats the same command.
 posts=world(()=>false,2);page=await show(h(Home));
 assert.equal(await linkClicks(async went=>{
  await press(button(page));await wait(6800);assert.equal(went(),0);assert.match(page.host.querySelector("[data-doctor-attend-status]").textContent,/Press again/);
  await act(async()=>list([second]));assert.match(page.host.querySelector("#doctor-attend-next").textContent,/First SYNTHETIC/);
  await press(button(page));await wait(300);
 }),1);
 assert.equal(posts.length,3);assert.ok(posts.every(x=>x[0]===T&&x[1]===posts[0][1]),"one patient, one command: "+JSON.stringify(posts));
 await page.close();document.cookie="__Host-synq_ops_csrf=; Path=/; Secure; Max-Age=0";
});
/** The prescription form is longer than the screen: "Read the patient's allergies…" stood above the fields while the doctor looked at the button. */
test("the answer of a consultation form is brought into view",()=>{
 const s=readFileSync(path.join(root,"apps/web/components/consultation/ConsultationDrawers.tsx"),"utf8");
 assert.match(s,/else answer\.current\?\.scrollIntoView\?\.\(\{block:"nearest"\}\);/);assert.match(s,/\{feedback&&<div ref=\{answer\}/);
});
/** The view went back to the words at the top while the reason was asked far below them. */
test("Prescribe: when a reason is asked the view goes to its field, also after a press without it; any other answer is shown at the top",async()=>{
 const seen=[],own=Object.getOwnPropertyDescriptor(dom.window.Element.prototype,"scrollIntoView");
 dom.window.Element.prototype.scrollIntoView=function(){seen.push(this.id||"answer");};
 try{
  const {page,send}=await stopped({matches:[{allergyId:H,substance:"Paracetamol",kind:"SAME_SUBSTANCE",family:null}]});
  await send();assert.equal(seen.at(-1),"cvw-rx-match");
  await type("#cvw-rx-match","Taken before without harm");await send();assert.equal(seen.at(-1),"cvw-rx-stop");
  seen.length=0;await send();assert.equal(seen.at(-1),"cvw-rx-stop","a press without the reason shows the field again");
  await type("#cvw-rx-stop","BENEFIT_OUTWEIGHS_RISK");await send();assert.equal(seen.at(-1),"answer");await page.close();
 }finally{if(own)Object.defineProperty(dom.window.Element.prototype,"scrollIntoView",own);else delete dom.window.Element.prototype.scrollIntoView;}
});
/** Inpatients > Order or prescribe opened the order list, and "New order" there asked for the patient again. */
test("Order or prescribe: New order goes on with the patient and the visit it was opened for; opened from the menu it hands over nobody",async()=>{
 serve();
 const {MedicationWorkbench}=real("apps/web/components/medication/MedicationWorkbench.tsx"),{handOffActivePatient,takeActivePatient}=real("apps/web/lib/patient-context/active-patient.ts"),m08=real("apps/web/lib/medication-prescribing/task-context.ts");
 const next=()=>{const seed=m08.takeContext();return takeActivePatient(seed?.patient?{patient:seed.patient}:null);};
 const link=()=>[...document.querySelectorAll("a")].find(a=>a.textContent.trim()==="New order"),stay=e=>e.preventDefault();
 const go=async over=>act(async()=>{link().dispatchEvent(new dom.window.MouseEvent("click",{bubbles:true,cancelable:true,button:0,...over}));});
 document.addEventListener("click",stay);
 try{
  handOffActivePatient({patient:P,encounter:V,target:"M08-S01"});
  const page=await show(h(MedicationWorkbench,{screen:"M08-S01"}));
  await go({ctrlKey:true});assert.equal(next(),null,"a new tab leaves nothing behind for the next page here");
  await go();const got=next();assert.equal(got?.patient,P);assert.equal(got.encounter,V);await page.close();
  const menu=await show(h(MedicationWorkbench,{screen:"M08-S01"}));await go();assert.equal(next(),null);await menu.close();
 }finally{document.removeEventListener("click",stay);}
});
test("Notes: a visit with more than fifty notes offers every one of them, and a page that fails is not shown as the whole list",async()=>{
 const id=n=>"d0000000-0000-4000-8000-"+String(n).padStart(12,"0"),row=n=>({id:id(n),status:"SIGNED",title:"Note "+n,confidential:false});
 let down=false;serve();
 globalThis.fetch=async a=>{const later=String(a).includes("afterId");return new Response(JSON.stringify({patientId:P,encounterId:V,data:later?{notes:[row(51)],nextId:null}:{notes:Array.from({length:50},(_,i)=>row(i+1)),nextId:id(50)}}),{status:later&&down?503:200});};
 const {NotePicker}=real("apps/web/components/shared-pickers/pickers.tsx"),picks=()=>[...document.querySelectorAll("#np option")].map(o=>o.textContent);
 const page=await show(h(NotePicker,{id:"np",patient:P,encounter:V,value:"",onChange(){}}));
 assert.equal(picks().length,52);assert.ok(picks().some(x=>x.includes("Note 51")));await page.close();
 down=true;const bad=await show(h(NotePicker,{id:"np",patient:P,encounter:V,value:"",onChange(){}}));
 assert.equal(picks().length,1);assert.match(bad.host.textContent,/Note index unavailable/);await bad.close();
 // The three other places that look for a note of the visit read every page as well.
 for(const f of ["components/notes/NoteWorkbench.tsx","components/dashboards/doctor/pages/ReferralsPage.tsx","lib/referrals/letter.ts"])
  assert.match(readFileSync(path.join(root,"apps/web",f),"utf8"),/everyPage(<[^(]+>)?\([^;]*note-index"/,f);
});
/** A result on a phone: words were one letter per line and the critical line was cut. */
test("a result on a phone keeps whole words, and its allergy and critical lines wrap",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/doctor/drawn/drawn.module.css"),"utf8"),narrow=css.slice(css.indexOf("@media(max-width:859px)"));
 assert.match(narrow,/\.box \.dl th,\.box \.dl td\{overflow-wrap:break-word;word-break:normal;min-width:72px/);assert.match(narrow,/\.box p>:global\(\.pill\)\{[^}]*white-space:normal/);
});
/** The search for a lost answer lasts seconds: a doctor who has left the page by then must not find this patient on the next one. */
test("Consult: leaving the page while the lost answer is looked for hands nobody to the next page",async()=>{
 const ME="d0000000-0000-4000-8000-000000000001";document.cookie="__Host-synq_ops_csrf=synthetic-session; Path=/; Secure";
 for(const leaves of [false,true]){
  serve();const served=globalThis.fetch;let posted=false,reads=0;
  const row=()=>ticket({state:reads>1?"IN_CONSULTATION":"CALLED",startedBy:reads>1?ME:null,pointId:T,source:"TRIAGE",emergency:false});
  globalThis.fetch=async(input,init={})=>{const p=String(input?.url??input);
   if(/consultation\/queue\/[^?]+$/.test(p)&&init.method==="POST"){posted=true;return new Response("{}",{status:503});}
   if(/consultation\/queue($|\?)/.test(p)&&!/scope=/.test(p)){if(posted)reads++;return new Response(JSON.stringify({entries:[row()],assignedPoints:1,hidden:0,truncated:false}),{status:200,headers:{"content-type":"application/json"}});}
   return served(input,init);};
  const handedTo=[];stubs["/clinical-workspace-entry"]={CLINICAL_WORKSPACE_ROUTE:"/workforce/consultation",clinicalWorkspaceSessionBoundary:()=>"s",handoffQueueWorkspace:c=>{handedTo.push(c.patient);return true;}};
  let ConsultationQueue;try{({ConsultationQueue}=queueOf(ME));}finally{delete stubs["/clinical-workspace-entry"];}
  const page=await show(h(ConsultationQueue,{lang:"en"}));await wait(300);
  const proto=dom.window.HTMLAnchorElement.prototype,click=proto.click;proto.click=()=>{};
  try{await act(async()=>page.host.querySelector("tr[data-entry] button[data-main]").click());await wait(400);if(leaves)await page.close();await wait(2400);}finally{proto.click=click;}
  assert.equal(posted,true);assert.deepEqual(handedTo,leaves?[]:[P]);if(!leaves)await page.close();
 }
 document.cookie="__Host-synq_ops_csrf=; Path=/; Secure; Max-Age=0";
});
/** My work shows "Consult next patient" and the queue's rows together. A's lost answer must never open A's chart over the patient pressed later. */
test("a later press wins: the patient whose lost answer is still looked for never opens over it, from the button or from a row",async()=>{
 const ME="d0000000-0000-4000-8000-000000000001",T2="a0000000-0000-4000-8000-000000000002",P2="b0000000-0000-4000-8000-000000000002";
 document.cookie="__Host-synq_ops_csrf=synthetic-session; Path=/; Secure";
 const {DOCTOR_TEXT}=await import("../apps/web/lib/dashboards/doctor.mjs"),handedTo=[];
 stubs["/CurrentStaff"]={useCurrentStaff:()=>ME};
 stubs["/clinical-workspace-entry"]={CLINICAL_WORKSPACE_ROUTE:"/workforce/consultation",clinicalWorkspaceSessionBoundary:()=>"s",handoffQueueWorkspace:c=>{handedTo.push(c.patient);return true;}};
 let LargeActions,ConsultationQueue;
 try{const load=loader(true);({LargeActions}=load("apps/web/components/dashboards/doctor/DoctorDashboard.tsx"));({ConsultationQueue}=load("apps/web/components/triage/ConsultationQueue.tsx"));}
 finally{delete stubs["/CurrentStaff"];delete stubs["/clinical-workspace-entry"];}
 const rows=[ticket({state:"CALLED",pointId:T,source:"TRIAGE",emergency:false}),ticket({entryId:T2,patientId:P2,encounterId:null,state:"CALLED",pointId:T,source:"TRIAGE",emergency:false})];
 const names={[P]:{name:"First SYNTHETIC",loading:false},[P2]:{name:"Second SYNTHETIC",loading:false}};
 for(const lost of [T,T2]){
  serve();handedTo.length=0;const served=globalThis.fetch,started=new Set();let fails=true;
  globalThis.fetch=async(input,init={})=>{const p=String(input?.url??input),json=(b,status=200)=>new Response(JSON.stringify(b),{status,headers:{"content-type":"application/json"}});
   if(/consultation\/queue\/[^?]+$/.test(p)&&init.method==="POST"){const id=p.split("/").at(-1);if(id===lost&&fails)return json({},503);started.add(id);return json({entryId:id,state:"IN_CONSULTATION",revision:2,encounterId:V,replay:false});}
   if(/consultation\/queue($|\?)/.test(p)&&!/scope=/.test(p))return json({entries:rows.map(r=>started.has(r.entryId)?{...r,state:"IN_CONSULTATION",startedBy:ME,revision:2,encounterId:V}:r),assignedPoints:1,hidden:0,truncated:false});
   return served(input,init);};
  const data={phases:{queue:"ready"},data:{queue:rows},names,queueNames:names,refresh(){}};
  const page=await show(h("div",null,h(LargeActions,{lang:"en",t:DOCTOR_TEXT.en,statuses:{},data}),h(ConsultationQueue,{lang:"en"})));await wait(300);
  const next=page.host.querySelector("button[data-doctor-attend]"),row=page.host.querySelector(`tr[data-entry="${T2}"] button[data-main]`);
  const [first,later]=lost===T?[next,row]:[row,next];
  await linkClicks(async()=>{
   await press(first);assert.deepEqual(handedTo,[]);
   await press(later);assert.deepEqual(handedTo,[lost===T?P2:P],"the later press opens its own patient");
   started.add(lost);await wait(6500);
   assert.deepEqual(handedTo,[lost===T?P2:P],"the patient found afterwards is not opened over it");
   // Nothing is dead: the button can be pressed again, and the row of the patient found stands under "In consultation".
   assert.equal(next.getAttribute("aria-busy"),null);assert.equal(page.host.querySelector("tr[data-entry] [aria-busy=true]"),null);
   fails=false;await press(next);assert.deepEqual(handedTo,[lost===T?P2:P,P]);
  });
  assert.match(page.host.textContent,/In consultation \([12]\)/);await page.close();
 }
 document.cookie="__Host-synq_ops_csrf=; Path=/; Secure; Max-Age=0";
});
/** The nurse worked in English, the doctor reads in French: chosen answers are translated, typed words are not touched. */
test("triage answers chosen from a list are read in the doctor's language",()=>{
 assert.equal(answerIn("No known allergy","fr"),"Aucune allergie connue");assert.equal(answerIn("Non","en"),"No");assert.equal(answerIn("Peanuts, swelling","fr"),"Peanuts, swelling");
});
/** What a doctor may not read was asked on every consultation; an admission that was asked for and a new follow-up were not said on the page. */
test("Consultation page: refused reads are not sent; the admission asked for and the follow-up without an appointment are shown",async()=>{
 const load=loader(false),{ViewerAccess}=load("apps/web/lib/app-shell/viewer-access.ts"),Overview=load("apps/web/components/consultation/ConsultationOverview.tsx").default;
 const asked=[];
 for(const may of [false,true]){
  asked.length=0;
  const world=serve({route:p=>{asked.push(p);return /beds\/proxy\/admission-requests/.test(p)?{items:may?[{encounterId:V,patientId:P,reason:"Severe malaria"}]:[],truncated:false}:/beds\/proxy\/placement/.test(p)?404:/scheduling\/proxy\/follow-ups/.test(p)?[{followUpId:T,patientRef:P,dueOn:"2026-12-30",reason:"Check the wound",status:"OPEN",stands:"DUE",appointmentId:null},{followUpId:"e0000000-0000-4000-8000-000000000009",patientRef:P,dueOn:"2026-11-02",reason:"Blood sugar again",status:"OPEN",stands:"MISSED",appointmentId:null},{followUpId:R,patientRef:V,dueOn:"2026-12-30",reason:"Someone else",status:"OPEN",appointmentId:null}]:undefined;}});
  world.admission=true;
  const word=may?"available":"role";
  const page=await show(h(ViewerAccess.Provider,{value:{"read.patientCover":word,"read.insurers":word,"read.healthIds":word}},h(Overview,{patientId:P,encounterId:V,locale:"en"})));await wait(900);
  for(const read of [/insurance\/proxy\/coverages/,/insurance\/proxy\/payers/,/health-id-links/])assert.equal(asked.some(p=>read.test(p)),may,String(read));
  assert.match(page.host.querySelector("[data-band-waiting]")?.textContent??"",may?/Admission requested, waiting for a bed/:/the ward was not told: press Admit/);
  await press(anyButton("Full record"));const tab=[...page.host.querySelectorAll("[role=tab]")].find(b=>/follow-up/i.test(b.textContent));assert.match(tab.textContent,/2/,"counted, the overdue one too");await press(tab);
  assert.match(page.host.querySelector("[data-follow-ups]")?.textContent??page.host.textContent,/Check the wound/);assert.doesNotMatch(page.host.textContent,/Someone else/);
  assert.match(page.host.querySelector("[data-follow-ups]").textContent,/Overdue, not seen yet · Blood sugar again/);
  assert.ok(asked.some(p=>p.includes("follow-ups")&&p.includes("patient="+P.toLowerCase())&&!p.includes("from=")),"the service picks the patient, and no start day hides an overdue one");
  await page.close();
 }
});
/** These services name a refusal in `error`. */
const refusing=(match,status,error)=>{const served=globalThis.fetch;globalThis.fetch=async(input,init)=>match.test(String(input?.url??input))?new Response(JSON.stringify({error}),{status,headers:{"content-type":"application/json"}}):served(input,init);};
test("Refer: the button waits until the notes of the visit are read, and says so",async()=>{
 serve(referrals());const served=globalThis.fetch;let answer;const notes=new Promise(r=>{answer=r;});
 globalThis.fetch=async(input,init)=>{if(/note-index/.test(String(input?.url??input)))await notes;return served(input,init);};
 const page=await referral(),button=anyButton("Reading the notes of this visit…");
 assert.ok(button,"the button says what it waits for");assert.equal(button.disabled,true);assert.doesNotMatch(document.body.textContent,/Choose the visit and its signed summary note/);
 answer();await wait(300);await press(anyButton("Sign and send referral"));await wait(300);
 assert.deepEqual(steps(),["create","action/R/authorize","action/R/send"]);await page.close();
});
test("Refer: an unsigned note is answered with \"sign it first\" and the way to that note",async()=>{
 serve(referrals());refusing(/proxy\/create$/,409,"document_not_signed");const served=globalThis.fetch;
 globalThis.fetch=async(input,init)=>/note-index/.test(String(input?.url??input))?new Response(JSON.stringify({patientId:P,encounterId:V,data:{notes:[{id:N,title:"Untitled draft",status:"DRAFT",confidential:false}]}}),{status:200}):served(input,init);
 const page=await referral();await type("#rp-note",N);await press(anyButton("Sign and send referral"));await wait(300);
 assert.match(document.body.textContent,/This note is not signed yet, so nothing was sent\. Sign it first/);assert.doesNotMatch(document.body.textContent,/document_not_signed/);
 const way=[...document.querySelectorAll("a")].find(a=>/Open the note to sign it/.test(a.textContent));assert.ok(way);assert.ok(!way.getAttribute("href").includes(N),"no number in the address");
 assert.match(way.getAttribute("href"),/note-signing-review$/,"the page where the note is signed, not the editor");
 await page.close();
});
for(const [status,attends] of [["TRANSFERRED",true],["ACCEPTED",false]])test("An own referral "+status+": the attendance is "+(attends?"recorded in the open referral, on its proof":"announced for later, without a button that leads nowhere"),async()=>{
 const F="f1000000-0000-4000-8000-000000000001",row={id:R,patient_ref:P,recipient_facility:H,reason_code:"SPECIALIST_OPINION",status,urgency:"ROUTINE",created_at:"2026-12-24T08:00:00Z",version:4};
 const rest=referrals();
 serve({...rest,route:(p,m)=>/proxy\/page/.test(p)?{items:[row],nextCursor:null}:/proxy\/detail\//.test(p)?row:/proxy\/(notices|registers|received)/.test(p)?[]:rest.route(p,m)});
 const {ReferralsPage}=real("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx");
 const page=await show(h(ReferralsPage,{lang:"en"}));await wait(400);
 const open=[...document.querySelectorAll("table button")].find(b=>/^Open/.test(b.textContent.trim()));await press(open);await wait(300);
 assert.ok(![...document.querySelectorAll("a")].some(a=>/Patient attended/.test(a.textContent)));
 if(attends){
  await press(anyButton("Patient attended"));assert.deepEqual(steps(),[]);assert.match(document.body.textContent,/Choose the proof that the patient attended first/);
  const field=[...document.querySelectorAll("label")].find(l=>/reference/i.test(l.textContent)&&l.querySelector("input")||l.htmlFor&&document.getElementById(l.htmlFor)?.tagName==="INPUT"&&/reference/i.test(l.textContent));
  const input=field.querySelector("input")??document.getElementById(field.htmlFor);input.id||="proof-by-hand";await type("#"+CSS_ID(input.id),F);
  await press(anyButton("Patient attended"));await wait(300);
  assert.deepEqual(steps(),["action/R/attend"]);assert.deepEqual(sent.at(-1).body,{expectedVersion:4,proofId:F});
 }else{assert.equal(anyButton("Patient attended"),undefined);assert.match(document.body.textContent,/recorded here once the handover/);}
 await page.close();
});
test("A sent referral to an outside hospital: no reminder; the reply is written, and the referral is closed on it without a proof",async()=>{
 const row={id:R,patient_ref:P,recipient_facility:H,reason_code:"SPECIALIST_OPINION",status:"SENT",urgency:"ROUTINE",created_at:"2026-12-24T08:00:00Z",version:3},rest=referrals({here:false});let refuse=true;
 const route=outside=>(p,m)=>/proxy\/page/.test(p)?{items:[row],nextCursor:null}:/proxy\/detail\//.test(p)?{...row,recipientOutside:outside}:/proxy\/(notices|registers|received)/.test(p)?[]:m==="POST"&&/close-outside$/.test(p)&&refuse?503:rest.route(p,m);
 const {ReferralsPage}=real("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx");
 const open=async()=>{const page=await show(h(ReferralsPage,{lang:"en"}));await wait(400);await press([...document.querySelectorAll("table button")].find(b=>/^Open/.test(b.textContent.trim())));await wait(300);return page;};
 serve({...rest,route:route(true)});let page=await open();
 assert.match(document.body.textContent,/This hospital receives nothing by itself\. Print the letter and telephone the hospital \(\+237 600 00 00 01\)/);
 assert.equal(anyButton("Send a reminder"),undefined);assert.doesNotMatch(document.body.textContent,/proof/i);
 const close="Save the reply and close the referral";
 await press(anyButton(close));assert.deepEqual(steps(),[]);assert.match(document.body.textContent,/Choose what happened first/);
 await type("#rs-happened","PATIENT_SEEN");await press(anyButton(close));assert.deepEqual(steps(),[]);assert.match(document.body.textContent,/Write what the hospital said first/);
 await type("#rs-reply","Seen by the surgeon");await press(anyButton(close));await wait(300);
 assert.deepEqual(steps(),["notice/R","action/R/close-outside"]);assert.deepEqual(sent.find(x=>/notice\//.test(x.p)).body,{kind:"OUTSIDE_REPLY",message:"Seen by the surgeon",reasonCode:"PATIENT_SEEN"});
 refuse=false;await press(anyButton(close));await wait(300);
 assert.deepEqual(steps(),["notice/R","action/R/close-outside","action/R/close-outside"],"the reply is not written twice");assert.deepEqual(sent.at(-1).body,{expectedVersion:3,proofId:null});
 await page.close();
 serve({...referrals(),route:route(false)});page=await open();assert.ok(anyButton("Send a reminder"));assert.equal(anyButton(close),undefined);assert.equal(document.querySelector("#rs-reply"),null);await page.close();
});
test("Where the hospital leaves urgent, answer and close to the referral office, a doctor is told so and is not offered those steps",async()=>{
 const row={id:R,patient_ref:P,recipient_facility:H,reason_code:"SPECIALIST_OPINION",status:"SENT",urgency:"ROUTINE",created_at:"2026-12-24T08:00:00Z",version:3},rest=referrals();
 const {ReferralsPage}=real("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx");
 for(const may of [true,false]){
  serve({...rest,route:(p,m)=>/register-settings/.test(p)?{settings:[],mayEscalateAnswerClose:may}:/proxy\/page/.test(p)?{items:[row],nextCursor:null}:/proxy\/detail\//.test(p)?row:/proxy\/(notices|registers|received)/.test(p)?[]:rest.route(p,m)});
  const page=await show(h(ReferralsPage,{lang:"en"}));await wait(400);await press([...document.querySelectorAll("table button")].find(b=>/^Open/.test(b.textContent.trim())));await wait(300);
  assert.equal(!!anyButton("Make it urgent"),may);assert.equal(/the referral office makes a referral urgent/.test(document.body.textContent),!may);
  assert.ok(anyButton("Send a reminder"),"a reminder stays");await page.close();
 }
});
/** React ids hold characters a selector must escape. */
function CSS_ID(id){return id.replace(/[^\w-]/g,c=>"\\"+c);}
test("Portal: bills and a queue number that no service supplies are said plainly, never as \"no bill\"",async()=>{
 const {pdict}=real("apps/web/lib/patient-portal/patient-i18n.ts"),{StateView}=real("apps/web/components/patient-portal/portal-core.tsx"),{QueueCallBanner}=real("apps/web/components/patient-portal/QueueCallBanner.tsx");
 for(const lang of ["en","fr"]){
  const t=pdict[lang];serve();refusing(/queue-status/,503,"queue_status_unavailable");
  const page=await show(h("div",null,h(StateView,{phase:"external",code:"billing_unavailable",t,onRetry(){}}),h(QueueCallBanner,{lang,subject:"",notHere:t.queueNotHere})));await wait(300);
  assert.ok(page.host.textContent.includes(lang==="en"?"This does not mean that you have no bill":"Cela ne veut pas dire que vous n'avez aucune facture"));
  assert.ok(page.host.textContent.includes(lang==="en"?"Your queue number is not shown here yet":"Votre numéro de file n'est pas encore affiché ici"));
  assert.doesNotMatch(page.host.textContent,/billing_unavailable/);assert.equal(page.host.querySelector("button"),null,"no retry that can only fail again");await page.close();
 }
 // A failure that passes says nothing about the number.
 serve();refusing(/queue-status/,503,"portal_unavailable");
 const page=await show(h(QueueCallBanner,{lang:"en",subject:"",notHere:"NOT HERE"}));await wait(300);assert.equal(page.host.textContent,"");await page.close();
 // The first page says it beside "Work waiting", where an unpaid bill would stand.
 assert.match(readFileSync(path.join(root,"apps/web/components/patient-portal/PatientPortal.tsx"),"utf8"),/workWaiting\}>\{bl\.code==="billing_unavailable"&&/);
});
for(const [lang,words] of [["en","Reading…"],["fr","Lecture…"]])test("Referrals ("+lang+"): a slow list says that it is being read, also when the forms beside it are there",async()=>{
 serve({route:p=>/proxy\/page/.test(p)?{items:[],nextCursor:null}:/proxy\/(notices|registers|received)/.test(p)?[]:undefined});
 const served=globalThis.fetch;let answer;const slow=new Promise(r=>{answer=r;});
 globalThis.fetch=async(input,init)=>{if(/proxy\/page/.test(String(input?.url??input)))await slow;return served(input,init);};
 const {ReferralsPage}=real("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx");
 const page=await show(h(ReferralsPage,{lang}));await wait(400);
 const panel=()=>page.host.querySelector("#rf2-panel-sent").textContent;
 assert.ok(panel().includes(words),panel());
 answer();await wait(400);assert.ok(!panel().includes(words));assert.match(panel(),lang==="fr"?/Aucune orientation/:/No referral/);
 await page.close();
});
/** The director's menu: "Access reviews" stands there for whoever may read that list, and not for whoever the page would refuse. */
for(const [lang,label] of [["en","Access reviews"],["fr","Revues d’accès"]])test("Director's menu ("+lang+"): the access reviews are offered only to who may read them",async()=>{
 const {setShellLang}=real("apps/web/lib/app-shell/lang-sync.ts"),{AppShell}=real("apps/web/components/app-shell/AppShell.tsx");setShellLang(lang);
 const statuses=Object.fromEntries(["M28","M29","M32","M33","M34","M34.exports","M40"].map(m=>[m,"available"]));
 for(const [role,grants,offered] of [["R38",[],false],["R38",["VIEW"],true],["R38",null,true],["R39",[],true]]){
  serve({route:p=>/screens\/my-authorities/.test(p)?(grants?{screens:[],emergencyAccess:[],grants}:503):undefined});
  const page=await show(h(AppShell,{shell:"workforce",state:{signedIn:true,identityReady:true,user:"Synthetic reviewer",facility:"F",statuses,roleProfile:role,language:lang}},h("p",null,"page")));await wait(400);
  const items=[...page.host.querySelectorAll("aside a")].map(a=>a.textContent.trim());
  assert.ok(items.length>5,items.join());
  assert.equal(items.some(x=>x.includes(label)),offered,role+" "+JSON.stringify(grants)+": "+items.join(" | "));
  await page.close();
 }
 setShellLang("en");
});
/** Blood bank: a write that was cut on its way back may be saved, so no form says "Nothing was saved" or "Not saved". */
const lostAnswers=[["cut",()=>{throw new TypeError("Failed to fetch");}],["503",()=>new Response(JSON.stringify({error:"blood_bank_unavailable"}),{status:503})]];
for(const lang of ["en","fr"])test("Blood bank ("+lang+"): after a lost answer a form says that it may be saved",async()=>{
 const {EmergencyReleases}=real("apps/web/components/blood-bank/EmergencyReleases.tsx"),{refusedMessage}=real("apps/web/lib/clinical/server-message.ts");
 const row={requestId:R,patientRef:P,product:"RBC",units:1,emergencyReason:"Bleeding",emergencySignedBy:T,emergencySignedAt:"2026-12-26T08:00:00Z",emergencyReviewedAt:null};
 for(const [name,lose] of lostAnswers){
  serve({route:p=>/blood-bank\/proxy\/requests/.test(p)?[row]:undefined});const served=globalThis.fetch;
  globalThis.fetch=async(input,init={})=>init.method==="POST"?lose():served(input,init);
  const page=await show(h(EmergencyReleases,{lang,patientName:()=>"Synthetic One",staff:()=>"Dr"}));
  await press(page.host.querySelector("table button"));
  const words=page.host.querySelector("[role=status]").textContent;
  assert.match(words,lang==="fr"?/^La réponse n’est pas arrivée\. C’est peut-être enregistré/:/^The answer did not arrive\. It may be saved/,name);
  await page.close();
 }
 // A refusal that did arrive still says "Not saved".
 assert.match(refusedMessage("Not saved. ","capability_denied",lang),/^Not saved\. /);
});
for(const lang of ["en","fr"])test("Blood register ("+lang+"): receiving a bag whose answer was lost is not called unsaved; without a network nothing was sent",async()=>{
 const {setShellLang}=real("apps/web/lib/app-shell/lang-sync.ts");setShellLang(lang);
 const nodeForm=globalThis.FormData;globalThis.FormData=dom.window.FormData;
 const {RegisterScreen}=real("apps/web/components/drawn-support/register/RegisterApp.tsx");
 const rule=[{kind:"STORAGE",code:"FRIDGE-1",storageCode:"FRIDGE-1",status:"APPROVED"}];
 serve({route:p=>/blood-bank\/proxy\/policy-rows/.test(p)?rule:/blood-bank\/proxy/.test(p)?[]:undefined});const served=globalThis.fetch;let posts=0,online=true;
 Object.defineProperty(dom.window.navigator,"onLine",{get:()=>online,configurable:true});
 globalThis.fetch=async(input,init={})=>{if(init.method==="POST"&&/blood-bank/.test(String(input))){posts++;throw new TypeError("Failed to fetch");}return served(input,init);};
 const page=await show(h(RegisterScreen,{id:"donors"}));await wait(300);
 const open=[...document.querySelectorAll("button")].filter(b=>/^(New|Nouveau|Nouvelle|Register|Enregistrer|Add|Ajouter)/.test(b.textContent.trim()))[0];
 assert.ok(open,[...document.querySelectorAll("button")].map(b=>b.textContent.trim()).join(" | "));await press(open);
 const form=document.querySelector("form.cx-form"),submit=async()=>{await act(async()=>form.requestSubmit(form.querySelector("button[type=submit]")));await wait(200);return document.querySelector("#ferr").textContent;};
 for(const e of form.querySelectorAll("input,select,textarea")){if(e.type==="checkbox")e.checked=true;else if(e.tagName==="SELECT")e.value=[...e.options].map(o=>o.value).filter(Boolean)[0];else e.value=e.type==="date"?"2026-12-26":e.type==="number"?"30":"Answer 1";}
 const lost=await submit();
 assert.equal(posts,1,lost);assert.match(lost,lang==="fr"?/n’est pas arrivée à temps\. C’est peut-être enregistré/:/did not come back in time\. It may be saved/);
 online=false;assert.match(await submit(),lang==="fr"?/hors connexion\. Rien n’a été enregistré/:/You are offline\. Nothing was saved/);assert.equal(posts,1);
 delete dom.window.navigator.onLine;globalThis.FormData=nodeForm;await page.close();setShellLang("en");
});
/** The top bar of the patient portal on a phone. jsdom lays nothing out, so the rules themselves are held: two rows of 48px controls that keep their size. */
test("Portal: on a phone the top bar has two rows, the sign-out button is whole, and the page starts below it",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/patient-portal/portal-drawn.module.css"),"utf8"),src=readFileSync(path.join(root,"apps/web/components/patient-portal/PatientPortal.tsx"),"utf8");
 assert.match(src,/styles\.shell\+" "\+styles\.twoRows/);
 assert.match(css,/@media\(max-width:900px\)\{\.tools\{flex:none\}\.tools button\[data-action\]\{white-space:nowrap\}\}/);
 const phone=css.slice(css.indexOf("@media(max-width:640px)"));
 assert.match(phone,/button\[data-action\]\{order:1;flex:none/);assert.match(phone,/\.topin::after\{content:"";order:2;flex:0 0 100%/);
 for(const part of [/:global\(\.top\)\{height:var\(--portal-top\)/,/:global\(#side\)\{top:var\(--portal-top\)/,/:global\(#main\.page\.cx\)\{margin-top:var\(--portal-top\)/])assert.match(phone,part);
});
/**
 * The nurse's bedside transfusion form against a service that keeps BloodStore's rules: the bag's version, one result per command number, one check per
 * person, one open reaction. The answer of the first press is lost after the service has saved it; the page reads the bag again; the nurse presses again.
 */
function bedside(start,checks=0){
 const unit={unitId:T,unitRef:"BAG-7",productCode:"PACKED_RED_CELLS",groupCode:"O+",state:start,version:5,expired:false,expiresAt:"2027-01-01T00:00:00Z",
  reservation:{patientRef:P,reactionOpen:false,bedsideChecksPassed:checks,wardReceivedAt:start==="ISSUED"&&!checks?null:"2026-12-26T08:00:00Z"}};
 const done=new Map(),records=[],posts=[];let mine=false,answers=[];
 const apply=b=>{
  const before=done.get(b.commandId),same=JSON.stringify({...b,commandId:0});
  if(before)return before.same!==same?[409,"idempotency_collision"]:unit.version!==b.expectedVersion+1?[409,"idempotency_result_superseded"]:[200];
  if(b.expectedVersion!==unit.version)return [409,"stale_version"];
  const r=unit.reservation;
  if(b.action==="BEDSIDE_CHECK"){if(mine)return [409,"bedside_checker_must_be_independent"];mine=true;r.bedsideChecksPassed++;}
  if(b.action==="RECEIVE_ON_WARD"){if(r.wardReceivedAt)return [409,"ward_receipt_already_recorded"];r.wardReceivedAt="2026-12-26T08:00:00Z";}
  if(b.action==="ADMINISTER"){if(unit.state!=="ISSUED")return [409,"invalid_state_transition"];unit.state="ADMINISTERED";}
  if(b.action==="REPORT_REACTION"){if(r.reactionOpen)return [409,"reaction_already_open"];r.reactionOpen=true;}
  if(b.action==="COMPLETE_TRANSFUSION")unit.done=true;
  unit.version++;done.set(b.commandId,{same});records.push(b.action);return [200];
 };
 serve();const other=globalThis.fetch;
 globalThis.fetch=async(input,init={})=>{
  const p=String(input?.url??input),json=(v,status=200)=>new Response(JSON.stringify(v),{status});
  if(!/blood-bank\/proxy/.test(p))return other(input,init);
  if(init.method!=="POST")return json(unit.done?[]:[structuredClone(unit)]);
  const body=JSON.parse(init.body),how=answers.shift();posts.push(body);
  if(how==="never")throw new TypeError("Failed to fetch");
  if(typeof how==="number")return json({error:"identity_denied"},how);
  const [status,error]=apply(body);
  if(how==="cut")throw new TypeError("Failed to fetch");
  if(how==="503")return json({error:"blood_bank_unavailable"},503);
  return json(error?{error}:unit,status);
 };
 return {unit,records,posts,answer:(...a)=>{answers=a;}};
}
const transfusion=async lang=>{real("apps/web/lib/app-shell/lang-sync.ts").setShellLang(lang);return show(h(real("apps/web/components/nursing/NurseTransfusion.tsx").NurseTransfusion,{patientId:P,encounterId:V}));};
const $=s=>document.querySelector(s),said2=()=>[...document.querySelectorAll("[data-nurse-transfusion] p[role=status][aria-live]")].map(p=>p.textContent).join();
const again=lang=>lang==="fr"?/^La réponse n’est pas arrivée.*appuyez de nouveau sans rien changer/:/^The answer did not arrive.*press it again without changing anything/;
async function bedsideTicks(){await type("#tx-bag","BAG-7");if($("#tx-wrist"))await press([...document.querySelectorAll("[data-nurse-transfusion] button")].find(b=>/Cannot scan|Pas de scan/.test(b.textContent)));
 for(const c of document.querySelectorAll("[data-nurse-transfusion] input[type=checkbox]"))if(!c.checked)await act(async()=>c.click());}
for(const lang of ["en","fr"])for(const how of ["cut","503"])test("Bedside transfusion ("+lang+", "+how+"): the 15-minute check pressed again after a lost answer is one check",async()=>{
 const s=bedside("ADMINISTERED",2),page=await transfusion(lang);
 await type("#tx-obs","BP 118/74");s.answer(how);await press($("[data-nurse-tx-obs]"));
 assert.match(said2(),again(lang));assert.equal($("#tx-obs").value,"BP 118/74","the words stay");
 await press($("[data-nurse-tx-obs]"));
 assert.deepEqual(s.posts[1],s.posts[0],"the very same step");assert.deepEqual(s.records,["RECORD_OBSERVATION"]);assert.equal(said2(),lang==="fr"?"Enregistré.":"Saved.");assert.equal($("#tx-obs").value,"");
 // The next check, in the same words, is a check of its own.
 await type("#tx-obs","BP 118/74");await press($("[data-nurse-tx-obs]"));
 assert.notEqual(s.posts[2].commandId,s.posts[0].commandId);assert.equal(s.records.length,2);
 await page.close();
});
for(const lang of ["en","fr"])test("Bedside transfusion ("+lang+"): receipt, check, start, reaction and finish are recorded once after a lost answer",async()=>{
 const refused=lang==="fr"?/Non enregistré/:/Not saved/;
 let s=bedside("ISSUED"),page=await transfusion(lang);
 s.answer("cut");await press($("[data-nurse-tx-receive]"));assert.match(said2(),again(lang));assert.equal($("[data-nurse-tx-receive]"),null);assert.deepEqual(s.records,["RECEIVE_ON_WARD"]);
 await bedsideTicks();s.answer("cut");await press($("[data-nurse-tx-check]"));assert.match(said2(),again(lang));
 await press($("[data-nurse-tx-check]"));assert.doesNotMatch(said2(),refused);assert.deepEqual(s.records,["RECEIVE_ON_WARD","BEDSIDE_CHECK"]);
 // The same nurse still cannot make the second check.
 await bedsideTicks();await press($("[data-nurse-tx-check]"));assert.match(said2(),refused);assert.equal(s.records.length,2);assert.equal(s.unit.reservation.bedsideChecksPassed,1);
 await page.close();
 s=bedside("ISSUED",2);page=await transfusion(lang);s.answer("cut");
 await act(async()=>$("[data-nurse-tx-start]").click());await wait();
 await press([...document.querySelectorAll("dialog button,[role=alertdialog] button,[role=dialog] button")].find(b=>/^(Start transfusion|Démarrer la transfusion)$/.test(b.textContent.trim())));await wait(200);
 assert.match(said2(),again(lang));assert.deepEqual(s.records,["ADMINISTER"]);assert.equal($("[data-nurse-tx-start]"),null,"a started bag offers no second start");
 for(const [field,value] of [["#tx-rxcat","ALLERGIC"],["#tx-rxsev","NON_SEVERE"],["#tx-rxstop","yes"],["[data-date-input] input[type=datetime-local]","2026-12-26T09:00"]])await type(field,value);
 assert.equal($("[data-nurse-tx-reaction]").disabled,false);
 // This time the service never got it: pressed again, it goes out as the same step, once.
 s.answer("never","cut");await press($("[data-nurse-tx-reaction]"));assert.match(said2(),again(lang));await press($("[data-nurse-tx-reaction]"));
 assert.equal(s.posts.at(-1).commandId,s.posts.at(-2).commandId);assert.deepEqual(s.records,["ADMINISTER","REPORT_REACTION"]);assert.equal($("[data-nurse-tx-reaction]"),null);assert.equal($("[data-nurse-tx-complete]"),null,"not finished while the reaction is open");
 s.unit.reservation.reactionOpen=false;s.unit.version++;await page.close();page=await transfusion(lang);
 await type("#tx-vol","60");s.answer("cut");await press($("[data-nurse-tx-complete]"));assert.deepEqual(s.records,["ADMINISTER","REPORT_REACTION","COMPLETE_TRANSFUSION"]);assert.equal($("[data-nurse-tx-complete]"),null);
 await page.close();
});
test("Bedside transfusion: nothing arrived, then signed out, then answered: still one step, and never called unsaved in between",async()=>{
 const s=bedside("ADMINISTERED",2),page=await transfusion("en");await type("#tx-obs","Pulse 88");
 s.answer("never",401);await press($("[data-nurse-tx-obs]"));await press($("[data-nurse-tx-obs]"));assert.match(said2(),again("en"));
 await press($("[data-nurse-tx-obs]"));assert.equal(new Set(s.posts.map(p=>p.commandId)).size,1);assert.deepEqual(s.records,["RECORD_OBSERVATION"]);
 await page.close();
});
test("Bedside transfusion: the bag moved on after a lost answer: the step is said to be recorded already; a clear refusal ends the step",async()=>{
 let s=bedside("ADMINISTERED",2),page=await transfusion("en");await type("#tx-obs","Pulse 88");
 s.answer("cut");await press($("[data-nurse-tx-obs]"));s.unit.version++;await press($("[data-nurse-tx-obs]"));
 assert.match(said2(),/already recorded/);assert.equal($("#tx-obs").value,"");assert.deepEqual(s.records,["RECORD_OBSERVATION"]);await page.close();
 s=bedside("ADMINISTERED",2);page=await transfusion("en");await type("#tx-obs","Pulse 88");
 s.unit.version++;await press($("[data-nurse-tx-obs]"));assert.match(said2(),/Not saved/);
 await press($("[data-nurse-tx-obs]"));assert.notEqual(s.posts[1].commandId,s.posts[0].commandId);assert.deepEqual(s.records,["RECORD_OBSERVATION"]);await page.close();
 real("apps/web/lib/app-shell/lang-sync.ts").setShellLang("en");
});
// The frame of the print preview keeps its window alive: it is closed with the page.
after(()=>dom.window.close());
