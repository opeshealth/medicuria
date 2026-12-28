// Day round of 26 December 2026: lists that arrive late reach the open form, the observation plan is on its tab, charts count every row,
// and the mortuary module home reads an address the web proxy serves.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import * as triage from "../apps/web/lib/dashboards/triage.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,"apps/web",p),"utf8");
const app=createRequire(path.join(root,"apps/web/package.json")),{JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html>",{url:"https://hospital.test/workforce/emergency"});
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent","CustomEvent"])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const cache=new Map();
/** The real files, translated; pages outside these tests are left out. */
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name.startsWith("react-dom"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,...p})=>h("a",p,children)};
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
const ED="apps/web/components/dashboards/triage/emergency/",en=a=>a;

test("beds, wards and the review time that are read late reach the open form; what was typed stays",async()=>{
 const {useForms}=load("apps/web/components/dashboards/dw/dw.tsx"),{edForm}=load(ED+"ed-forms.ts");
 let forms,sent=null;const run={bedChange:async v=>{sent=v;}},ctx=x=>({levels:[],run,...x});
 const Page=()=>{forms=useForms();return forms.node;};
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);await act(async()=>page.render(h(Page)));
 await act(async()=>forms.open(edForm("bedChange",en,ctx({beds:[],bedsState:"reading"}))));
 assert.match(host.textContent,/The list of beds is being read/);
 const plan=host.querySelector("#f-plan"),type=(el,x)=>act(async()=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,x);el.dispatchEvent(new dom.window.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));});
 await type(plan,"SYNTHETIC watch");
 await act(async()=>forms.refresh(edForm("handoverSend",en,ctx({toWard:true,wards:[]}))));assert.ok(host.querySelector("#f-bed"),"another form never replaces the open one");
 await act(async()=>forms.refresh(edForm("bedChange",en,ctx({beds:[["OBS 1","OBS 1"]],bedsState:"read",reviewMinutes:30}))));
 assert.equal(host.querySelector("#f-plan").value,"SYNTHETIC watch");assert.equal(host.querySelector("#f-mins").value,"30");assert.doesNotMatch(host.textContent,/being read/);
 await type(host.querySelector("#f-bed"),"OBS 1");await act(async()=>host.querySelector("button[type=submit]").click());
 assert.deepEqual(sent,{bed:"OBS 1",mins:"30",plan:"SYNTHETIC watch"});assert.ok(!host.querySelector("#f-bed"),"saved, so the form is closed");
 await act(async()=>forms.refresh(edForm("bedChange",en,ctx({beds:[]}))));assert.ok(!host.querySelector("#f-bed"),"a late list never opens a closed form");
 await act(async()=>page.unmount());
});
test("the ward is chosen from the list; it is typed only when the wards could not be read",()=>{
 const {edForm}=load(ED+"ed-forms.ts"),first=wards=>edForm("handoverSend",en,{levels:[],toWard:true,wards}).fields[0];
 assert.equal(first(null).k,"ward");assert.equal(first([["w1","Medicine"]]).k,"ward");assert.equal(first([]).k,"to");
 const bed=bedsState=>edForm("bedChange",(_,fr)=>fr,{levels:[],beds:[],bedsState}).note;
 assert.match(bed("unread"),/n’a pas pu être lue/);assert.match(bed("read"),/Aucun lit/);
 const page=read(ED.slice(9)+"EdCase.tsx");assert.match(page,/late\.current=\(\)=>\{f\.refresh\("bedChange",bedForm\(\)\);f\.refresh\("handoverSend",handForm\(\)\)/);
});
test("the plan of an observation is the last one written with a bed since it began",()=>{
 const {observationPlan}=load(ED+"ed-events.ts"),bed=note=>({kind:"OBS_BED",note}),stage=code=>({kind:"STAGE",code});
 assert.equal(observationPlan([stage("OBSERVATION"),bed("first"),bed(null)]),"first");assert.equal(observationPlan([bed("before the stage"),stage("OBSERVATION")]),"before the stage");
 assert.equal(observationPlan([stage("OBSERVATION"),bed("old"),stage("TREATMENT"),stage("OBSERVATION"),bed(null)]),null);
 assert.match(read(ED.slice(9)+"EdCase.tsx"),/\[tr\("Plan","Plan"\),evs\?observationPlan\(evs\)/);
});
test("By priority of the emergency home counts signed triages only; every level keeps its bar",()=>{
 const rows=[["P2","ASSESSED"],["P1","ASSESSING"],[null,"ARRIVED"],["P2","HANDED_OVER"]].map(([priorityCode,stage])=>({priorityCode,stage})),name=c=>({P1:"Immediate",P2:"Urgent"})[c]??null,levels=[{code:"P1"},{code:"P2"}];
 assert.deepEqual(triage.signedPriorityBars(rows,levels,name,"Not triaged",true),[["Immediate",0],["Urgent",2],["Not triaged",2]]);
 assert.deepEqual(triage.signedPriorityBars(rows,levels,name,"Not triaged"),[["Urgent",2],["Not triaged",2]]);
 assert.deepEqual(triage.signedPriorityBars([],levels,name,"Not triaged",true),[]);
 assert.match(read(ED.slice(9)+"EdScreens.tsx"),/signedPriorityBars\(inDept,/,"the same patients as the list beside it");
});
test("In the department counts today's visits; a visit left open from an earlier day stays listed and is counted apart",()=>{
 const s=read(ED.slice(9)+"EdScreens.tsx");
 assert.match(s,/label:t\.kInDept,value:laterWaiting\?"—":q4\(today\(inDept\)\),hint:laterWaiting\?undefined:older\(inDept\)/);
 assert.match(s,/label:t\.kTriage,value:q4\(today\(toTriage\)\),hint:older\(toTriage\)/);
 assert.match(read(ED.slice(9)+"ed-context.tsx"),/ofToday=.*isHospitalToday\(r\.arrivedAt,now\)\|\|!!c\?\.lastAt&&isHospitalToday\(c\.lastAt,now\)/);
});
test("By priority counts every row, also while the names of the priorities are not read",()=>{
 const rows=["P2","P1","P2",null].map(priorityCode=>({priorityCode})),name=c=>({P1:"Immediate"})[c]??null;
 assert.deepEqual(triage.priorityBars(rows,null,name,"No priority yet"),[["Immediate",1],["P2",2],["No priority yet",1]]);
 assert.deepEqual(triage.priorityBars(rows,[{code:"P2"},{code:"P1"},{code:"P9"}],name,"-").map(x=>x[1]),[2,1,1]);
 assert.deepEqual(triage.priorityBars([],null,name,"-"),[]);
 const s=read(ED.slice(9)+"EmergencyViews.tsx");for(const id of ["rp-prio","rp-stage"])assert.ok(s.includes(`id="${id}">{ofQueue(`),id+" says when the list is not read");
});
test("the mortuary module home asks for a register list that the web proxy serves",()=>{
 const url=read("components/app-shell/FallbackRoleWidgets.tsx").match(/title:\{en:"Mortuary Bay[\s\S]*?secondaryEndpoint:"([^"]+)"/)[1];
 assert.equal(url.split("?")[0],"/api/operations/proxy/M27/registers");assert.match(read("app/api/operations/proxy/[...segments]/route.ts"),/m27Registers=\/\^M27\\\/registers\$\//);
 assert.match(read("components/app-shell/FallbackRoleWidgets.tsx"),/r\.recordRef/);
});
