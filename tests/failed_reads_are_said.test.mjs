// Safety audit of 22 December 2026 (HAZ-17, HAZ-18, HAZ-21, F-08, F-09): a read that failed or was refused is said in words on the nurse and
// triage screens, and "sent" is never shown as "told". The real components run in jsdom with synthetic answers; never clinical acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce",pretendToBeVisual:true});
for(const k of ["window","document","HTMLElement","Element","Node","Event","CustomEvent","KeyboardEvent","MutationObserver","sessionStorage","localStorage","getComputedStyle","requestAnimationFrame","cancelAnimationFrame"])globalThis[k]=k==="window"?dom.window:dom.window[k];
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
dom.window.scrollTo=()=>{};
const React=app("react"),{createRoot}=app("react-dom/client"),ts=app("typescript");
const mjs=new Map(),cache=new Map();
/** ES modules cannot be required synchronously by the transpiled code: they are imported first. */
async function ready(file,seen=new Set()){
 if(seen.has(file)||!existsSync(file))return;seen.add(file);
 for(const [,name] of readFileSync(file,"utf8").matchAll(/(?:from\s*|import\s*\(\s*|import\s+)"(\.[^"]+)"/g)){
  const t=path.resolve(path.dirname(file),name);
  if(/\.(css|json)$/.test(name))continue;
  if(name.endsWith(".mjs")){if(!mjs.has(t))mjs.set(t,await import(pathToFileURL(t).href));continue;}
  const f=[t,t+".ts",t+".tsx",t+"/index.ts",t+"/index.tsx"].find(x=>/\.tsx?$/.test(x)&&existsSync(x));if(f)await ready(f,seen);
 }
}
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const req=name=>{
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name==="next/navigation")return {useSearchParams:()=>null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){},prefetch(){}})};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  const t=path.resolve(path.dirname(file),name);
  if(mjs.has(t))return mjs.get(t);
  if(name.startsWith(".")&&!name.endsWith(".json")){const f=[t,t+".ts",t+".tsx",t+"/index.ts",t+"/index.tsx"].find(x=>/\.tsx?$/.test(x)&&existsSync(x));if(f)return load(f);}
  return name.startsWith(".")?from(name):app(name);
 };
 new Function("require","module","exports",out)(req,module,module.exports);return module.exports;
}
const P="5f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",E="4f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",C="3f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",A="6f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
/** Shows one component; answer(url,init) gives [status,body], or throws for a lost connection. Unknown addresses answer 404. */
async function show(file,name,props,answer){
 const calls=[];
 globalThis.fetch=dom.window.fetch=async(u,init={})=>{const url=String(u);calls.push([init.method??"GET",url,init.body]);
  const [status,body]=answer(url,init)??[404,{}];
  return {ok:status<300,status,headers:new Headers({"content-type":"application/json"}),json:async()=>body??{},text:async()=>JSON.stringify(body??{})};};
 const f=path.join(root,"apps/web",file);await ready(f);
 const host=document.createElement("div");document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(f)[name],props));
 return {host,calls,close(){r.unmount();host.remove();}};
}
async function until(check,what){for(let i=0;i<150;i++){if(check())return;await new Promise(r=>setTimeout(r,20));}assert.fail("not seen: "+what);}
const button=(host,label)=>[...host.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
function fill(el,value){
 const proto=el.tagName==="SELECT"?dom.window.HTMLSelectElement:dom.window.HTMLInputElement;
 Object.getOwnPropertyDescriptor(proto.prototype,"value").set.call(el,value);
 el.dispatchEvent(new dom.window.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));
}

const VITALS="components/nursing/NurseVitalsRecord.tsx";
/** Records one set of readings; alerts() answers the read of the alert register. */
async function record(readings,alerts){
 const closed=[];let revision=1;
 const s=await show(VITALS,"NurseVitalsRecord",{patientId:P,encounterId:E,onClose:(...a)=>closed.push(a)},(url,init)=>
  url.endsWith("/summary")?[200,{patientId:P,encounterId:E,data:{revision}}]:url.endsWith("/observation-commands")?[200,{revision:++revision}]
  :url.includes("observation-governance/alerts?observationId=")?alerts(url,init):undefined);
 await until(()=>s.host.querySelector("#nv-t"),"the form");
 for(const [k,v] of Object.entries({t:"37",sys:"120",dia:"80",hr:"80",rr:"16",o2:"97",oxygen:"ROOM_AIR",avpu:"A",...readings}))fill(s.host.querySelector("#nv-"+k),v);
 await until(()=>s.host.querySelector("#nv-avpu").value==="A","the values");
 s.host.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));
 const posts=()=>s.calls.filter(([m,u])=>m==="POST"&&u.endsWith("/observation-commands")).length;
 return {...s,closed,posts};
}
test("HAZ-18: normal readings whose alerts could not be read are not closed as all clear; Try again reads the alerts only",async()=>{
 let up=false;
 const s=await record({},()=>up?[200,{items:[]}]:[503,{}]);
 await until(()=>/Alerts could not be checked/.test(s.host.textContent),"the message");
 assert.match(s.host.textContent,/Readings saved/);assert.deepEqual(s.closed,[]);
 const sent=s.posts();up=true;button(s.host,"Try again").click();
 await until(()=>s.closed.length,"the form closes once the alerts are read");
 assert.equal(s.closed[0][0],"Readings saved");assert.equal(s.posts(),sent,"no reading is sent twice");s.close();
});
test("HAZ-18: an alert found by Try again tells the nurse to tell the doctor",async()=>{
 let up=false;
 const s=await record({},()=>up?[200,{items:[{kind:"CRITICAL"}]}]:[200,{}]);// 200 without the list is a failed read too
 await until(()=>/Alerts could not be checked/.test(s.host.textContent),"the message");
 up=true;button(s.host,"Try again").click();
 await until(()=>s.closed.length,"closed");assert.match(s.closed[0][0],/Tell the doctor/);s.close();
});
test("HAZ-18: leaving without the check keeps the warning on the list, and a refused read counts as unread",async()=>{
 const s=await record({},()=>[403,{}]);
 await until(()=>button(s.host,"Back to the list"),"the way back");button(s.host,"Back to the list").click();
 assert.match(s.closed[0][0],/Alerts could not be checked/);s.close();
});
test("HAZ-18: worrying readings keep Tell doctor and also say the alerts were not checked",async()=>{
 const s=await record({rr:"26"},()=>{throw new TypeError("connection lost");});
 await until(()=>/Alerts could not be checked/.test(s.host.textContent),"the message");
 assert.ok(button(s.host,"Tell doctor"));assert.match(s.host.textContent,/Saved and flagged/);s.close();
});
test("HAZ-18: with every alert read and none raised, the form closes as before",async()=>{
 const s=await record({},()=>[200,{items:[]}]);
 await until(()=>s.closed.length,"closed");assert.equal(s.closed[0][0],"Readings saved");s.close();
});

const TELL="components/nursing/NurseTellDoctor.tsx";
const alert=x=>({alertId:A,patientId:P,kind:"CRITICAL",version:1,resolved:false,escalatedAt:null,route:"ON_DUTY_TEAM",recipientId:null,handoff:"PENDING",...x});
async function tell(after){
 let sent=false;
 const s=await show(TELL,"NurseTellDoctor",{patientId:P},(url)=>url.includes("/escalate")?(sent=true,[200,{}]):url.includes("observation-governance/alerts")?[200,{items:[alert(sent?after:{})]}]:undefined);
 await until(()=>button(s.host,"Tell doctor"),"the button");button(s.host,"Tell doctor").click();
 return s;
}
test("HAZ-17: a sent alert says sent, with the time, and never that the doctor was told or took it",async()=>{
 const s=await tell({escalatedAt:"2026-12-22T08:00:00Z",handoff:"ACCEPTED"});
 await until(()=>/Alert sent to the doctor at \d/.test(s.host.textContent),"the sentence");
 assert.match(s.host.textContent,/not yet an answer from a person/);assert.doesNotMatch(s.host.textContent,/Doctor told|Taken by the doctor/);s.close();
});
test("HAZ-17: without a time of sending in the answer read back, no time is claimed",async()=>{
 const s=await tell({});
 await until(()=>/could not be read back/.test(s.host.textContent),"the sentence");assert.doesNotMatch(s.host.textContent,/Alert sent to the doctor at/);s.close();
});

test("an alert that has not arrived is never called sent: the nurse is told to call, at once and at the end",async()=>{
 const later=globalThis.setTimeout;
 try{
  const s=await tell({escalatedAt:"2026-12-28T08:00:00Z",handoff:"PENDING"});
  await until(()=>/If it is urgent, call the doctor now/.test(s.host.textContent),"the words while it is on its way");
  assert.doesNotMatch(s.host.textContent,/Alert sent/);
  globalThis.setTimeout=(f,ms,...a)=>later(f,Math.min(ms??0,20),...a);// only the later waits
  await new Promise(r=>later(r,2500));
  await until(()=>/has not reached the doctor yet. Call the doctor directly/.test(s.host.textContent),"the words at the end");
  assert.doesNotMatch(s.host.textContent,/Alert sent/);s.close();
 }finally{globalThis.setTimeout=later;}
});

const INTAKE="components/triage/EmergencyIntakeWorkbench.tsx";
async function arrival(search,names=[200,{items:[{patientId:P,legalName:"Awa Synthetic",dateOfBirth:"1990-01-01"}]}]){
 const s=await show(INTAKE,"EmergencyIntakeWorkbench",{embedded:true},(url,init)=>url.includes("/proxy/search")?search():url.includes("/proxy/names")?names
  :url.includes("/emergency-intake")&&init.method==="POST"?[503,{}]:undefined);
 await until(()=>s.host.querySelector("#ei-name"),"the form");fill(s.host.querySelector("#ei-name"),"Awa Synthetic");
 return s;
}
const found=[200,{items:[{patientId:P}]}];
for(const [what,search,words] of [["refused",()=>[403,{}],/Your role cannot search known patients/],["failed",()=>[503,{}],/Known patients could not be searched/],
 ["lost",()=>{throw new TypeError("connection lost");},/Known patients could not be searched/],["limited",()=>[429,{}],/Too many searches/],["signed out",()=>[401,{}],/session has ended/]])
 test("HAZ-21: a search that was "+what+" is said, and the arrival can still be registered",async()=>{
  const s=await arrival(search);
  await until(()=>words.test(s.host.textContent),"the message");assert.match(s.host.textContent,/may already have a record/);
  const go=button(s.host,"Register arrival");assert.equal(go.disabled,false);
  s.host.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));
  await until(()=>s.calls.some(([m,u])=>m==="POST"&&u.includes("/emergency-intake")),"the registration is sent");s.close();
 });
test("HAZ-21: Try again searches again and the message goes",async()=>{
 let up=false;const s=await arrival(()=>up?found:[503,{}]);
 await until(()=>/could not be searched/.test(s.host.textContent),"the message");up=true;button(s.host,"Try again").click();
 await until(()=>/Awa Synthetic · 1990/.test(s.host.textContent),"the known patient");assert.doesNotMatch(s.host.textContent,/could not be searched/);s.close();
});
test("HAZ-21: patients found whose names were not read are said, not dropped in silence",async()=>{
 const s=await arrival(()=>found,[403,{}]);
 await until(()=>/could not be shown/.test(s.host.textContent),"the message");s.close();
});
test("HAZ-21: a record chosen before the search failed is not kept behind an empty list",async()=>{
 let up=true;const s=await arrival(()=>up?found:[503,{}]);
 const known=()=>s.host.querySelector("select[name=known]");
 await until(()=>known().options.length===2,"the known patient");fill(known(),P);await until(()=>known().value===P,"chosen");
 up=false;fill(s.host.querySelector("#ei-name"),"Another Person");
 await until(()=>/could not be searched/.test(s.host.textContent),"the message");
 s.host.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));
 const sent=()=>s.calls.find(([m,u])=>m==="POST"&&u.includes("/emergency-intake"));
 await until(sent,"the registration");assert.equal(JSON.parse(sent()[2]).patientId,undefined);s.close();
});

const QUEUE="app/workforce/clinical/TriageQueueWorkspace.tsx";
const row={patientId:P,caseId:C,stage:"ARRIVED",revision:1,station:null,assignee:null,arrivedAt:"2026-12-22T08:00:00Z",paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:null,paymentState:null,paymentCheckedAt:null};
const LINE=/Some priorities or names could not be read/;
const queue=(ann,name)=>show(QUEUE,"default",{},url=>url.includes("/facility-queue")?[200,{items:[row]}]:url.includes("/annotations/")?ann():url.includes("/proxy/read/")?name():undefined);
const goodAnn=[200,{cases:[{caseId:C,waitSeconds:60,priority:null,overdue:false,reassessmentDueAt:null}]}],goodName=[200,{patientId:P,identityStatus:"VERIFIED",legalName:"Awa Synthetic",dateOfBirth:"1990-01-01"}];
for(const [what,ann,name] of [["priority",()=>[503,{}],()=>goodName],["name",()=>goodAnn,()=>[403,{}]],["lost priority",()=>{throw new TypeError("lost");},()=>goodName],["left-out case",()=>[200,{cases:[]}],()=>goodName]])
 test("F-08/F-09: a "+what+" that was not read is said once in the triage queue",async()=>{
  const s=await queue(ann,name);await until(()=>LINE.test(s.host.textContent),"the line");
  assert.equal(s.host.textContent.match(new RegExp(LINE,"g")).length,1);s.close();
 });
test("F-08/F-09: Try again reads again and the line goes; nothing is said when all was read",async()=>{
 let up=false;const s=await queue(()=>up?goodAnn:[503,{}],()=>goodName);
 await until(()=>LINE.test(s.host.textContent),"the line");up=true;
 [...s.host.querySelectorAll("[data-kind=unavailable]")].find(x=>LINE.test(x.textContent)).querySelector("button").click();
 await until(()=>!LINE.test(s.host.textContent)&&/Awa Synthetic/.test(s.host.textContent),"the line goes");s.close();
});
test("the new sentences exist in French",()=>{
 const src=f=>readFileSync(path.join(root,"apps/web",f),"utf8");
 assert.match(src(VITALS),/Les alertes n’ont pas pu être vérifiées/);assert.match(src(TELL),/Alerte envoyée au médecin à \{t\}/);
 assert.match(src(INTAKE),/Les patients connus n’ont pas pu être recherchés/);assert.match(src(QUEUE),/Certaines priorités ou certains noms n'ont pas pu être lus/);
});
test.after(()=>setTimeout(()=>process.exit(process.exitCode??0),50).unref());

// An emergency found at the first look on the triage queue marks the case and alerts nobody by itself: the escalation tells the doctor.
for(const [what,alerted,said] of [["reaches the doctor",[200,{revision:3}],/The doctor is alerted/],["that alerted nobody is said",[503,{}],/The doctor was NOT alerted/]])
 test("an emergency at the first look of the triage queue "+what,async()=>{
  const proto=dom.window.HTMLDialogElement.prototype;proto.showModal=function(){this.open=true;};proto.close=function(){this.open=false;};
  const sent=[];
  const s=await show(QUEUE,"default",{},(url,init)=>{
   if(url.includes("/triage/commands/")){const b=JSON.parse(init.body);sent.push(b);return b.action==="FIRST_LOOK"?[200,{revision:2}]:alerted;}
   return url.includes("/facility-queue")?[200,{items:[row]}]:url.includes("/annotations/")?goodAnn:url.includes("/proxy/read/")?goodName:url.endsWith("/triage/"+P+"/"+C)?[200,{case:{}}]:undefined;});
  await until(()=>s.host.querySelector("tbody tr"),"the patient");s.host.querySelector("tbody tr").click();
  await until(()=>button(s.host,"First look: emergency"),"the button");button(s.host,"First look: emergency").click();
  await until(()=>s.host.querySelector("dialog input"),"the reason");fill(s.host.querySelector("dialog input"),"Severe bleeding");
  await until(()=>s.host.querySelector("dialog button[type=submit]").disabled===false,"the reason taken");
  s.host.querySelector("dialog form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));
  await until(()=>said.test(s.host.textContent),"the answer");
  assert.deepEqual([...new Set(sent.map(b=>b.action))],["FIRST_LOOK","ESCALATION_RAISED"]);
  const call=sent.find(b=>b.action==="ESCALATION_RAISED");
  assert.equal(call.expectedRevision,2);assert.equal(call.rationale,"Severe bleeding");assert.equal(call.screen,"M03-S03");
  assert.equal(new Set(sent.filter(b=>b.action==="ESCALATION_RAISED").map(b=>b.commandId)).size,1,"a repeat is the same command");
  s.close();
 });
