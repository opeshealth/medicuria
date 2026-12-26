// Theatre forms of the day (13-theatre.html): the time of a step follows the clock until it is changed or sent, a refused booking says so in its own
// form, and a correction keeps what was already recorded.
import test,{mock} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce"});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.Event=dom.window.Event;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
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
const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,30));});
const dir="apps/web/components/surgery-and-theatre/";
const type=(el,value)=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(el,value);el.dispatchEvent(new dom.window.Event("input",{bubbles:true}));};
async function shown(node){const host=document.createElement("div");document.body.append(host);const r=createRoot(host);await act(async()=>r.render(node));return {host,end:()=>act(async()=>r.unmount())};}

test("the time follows the clock until the person changes it, or the complete form is sent",async()=>{
 mock.timers.enable({apis:["setInterval","Date"],now:new Date("2026-12-26T08:00:00Z")});
 try{
  const {NowInput}=load(dir+"NowInput.tsx");
  const page=await shown(h("form",{noValidate:true,onSubmit:e=>e.preventDefault()},h(NowInput,{name:"at",label:"End",lang:"en"}),h("input",{name:"summary",required:true})));
  const at=()=>page.host.querySelector("[name=at]").value,send=()=>act(async()=>{page.host.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));});
  const first=at();assert.match(first,/^2026-12-26T\d\d:00/);
  // Two hours of operation with the page open.
  await act(async()=>mock.timers.tick(7_200_000));const later=at();assert.notEqual(later,first);
  // An incomplete form is not sent, so the clock goes on; a complete one keeps its time for the retry.
  await send();await act(async()=>mock.timers.tick(120_000));const third=at();assert.notEqual(third,later);
  await act(async()=>type(page.host.querySelector("[name=summary]"),"Done"));
  await send();await act(async()=>mock.timers.tick(600_000));assert.equal(at(),third);
  await page.end();
  const own=await shown(h("form",null,h(NowInput,{name:"at",label:"End",lang:"en"})));
  await act(async()=>type(own.host.querySelector("[name=at]"),"2026-12-26T07:15"));
  await act(async()=>mock.timers.tick(600_000));assert.equal(own.host.querySelector("[name=at]").value,"2026-12-26T07:15");
  await own.end();
 }finally{mock.timers.reset();}
});

test("an update of the assessment and a correction of a medicine open with the times already recorded",async()=>{
 const id="11111111-1111-4111-8111-111111111111",sent=[];
 const reply=v=>({ok:true,status:200,headers:new Headers({"content-type":"application/json"}),json:async()=>v,text:async()=>JSON.stringify(v)});
 globalThis.fetch=async(url,init)=>{
  if(init?.method==="POST"){sent.push(JSON.parse(init.body));return reply({});}
  if(String(url).includes("preop-assessments"))return reply({items:[{assessmentId:id,asaClass:2,emergency:false,airway:"Easy",lastFoodAt:"2026-12-25T19:30:00Z",plannedAnaesthesia:"SPINAL",bloodReserved:false,resultsSeen:true,correctsId:null,recordedBy:id,recordedAt:"2026-12-25T20:00:00Z"}]});
  if(String(url).includes("medications"))return reply({items:[{entryId:id,kind:"FLUID",name:"Saline",dose:"500 mL",route:"IV",givenAt:"2026-12-26T06:45:00Z",givenBy:id,correctsId:null,correctionReason:null,recordedAt:"2026-12-26T06:46:00Z"}]});
  return reply({items:[],people:[]});
 };
 const profile=load("apps/web/lib/facility-profile.ts"),{AssessmentCard,MedicationCard}=load(dir+"PeriopCards.tsx");
 const {NEUTRAL_PROFILE}=load("apps/web/lib/facility-configuration/facility-settings.ts");
 profile.adoptFacilityProfile({...NEUTRAL_PROFILE,timeZone:"Africa/Douala"});
 const press=async(host,word)=>{const b=[...host.querySelectorAll("button")].find(x=>x.textContent.includes(word));assert.ok(b,word);await act(async()=>b.click());await settle();};
 const a=await shown(h(AssessmentCard,{caseId:id,lang:"en"}));await settle();await press(a.host,"Update assessment");
 assert.equal(a.host.querySelector("[name=foodDay]").value,"2026-12-25");assert.equal(a.host.querySelector("[name=foodTime]").value,"20:30");
 await act(async()=>a.host.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));await settle();
 assert.equal(new Date(sent[0].lastFoodAt).toISOString(),"2026-12-25T19:30:00.000Z");await a.end();
 const m=await shown(h(MedicationCard,{caseId:id,lang:"en",canRecord:true}));await settle();await press(m.host,"Correct details");
 assert.equal(m.host.querySelector("[name=day]").value,"2026-12-26");assert.equal(m.host.querySelector("[name=at]").value,"07:45");await m.end();
});

test("a refused booking or closing is said inside the form in front, and a note is sent again with its first time",()=>{
 const wb=readFileSync(path.join(root,dir+"M14Workbench.tsx"),"utf8");
 assert.match(wb,/\{inFront\}\s*\{submit\(t\.submitBooking/);assert.match(wb,/\{inFront\}\s*\{submit\(locale==="fr"\?"Fermer la demande"/);
 assert.match(wb,/entryKind:"NOTE",value,observedAt:noteAt\.current\.at/);
});
