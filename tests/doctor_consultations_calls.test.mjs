// Speed finding S1 (22 December 2026): the doctor's Consultations page took 8 s; it asked three services for every open consultation and one
// more for every name. With 30 rows the page must ask once for the steps and once for the names, whatever the number of rows.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/doctor"});
for(const k of ["window","document","HTMLElement","Element","Node","Event","MouseEvent"])globalThis[k]=dom.window[k]??dom.window;
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React;
const zone="Africa/Douala";
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/doctor"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>React.createElement("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{},timeZone:zone}),showTime:v=>String(v),facilityZone:()=>zone,facilityToday:()=>"2026-12-22",showDate:v=>String(v)};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}

import {readConsultationProgress,validConsultationProgress} from "../apps/web/lib/staff-worklists.mjs";
const id=(kind,n)=>kind+"0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const own=Array.from({length:30},(_,i)=>({entryId:id("a",i),patientId:id("b",i),encounterId:id("c",i),hasTriage:false,startedAt:"2026-12-22T07:00:00Z",pointNameEn:"Room A",pointNameFr:"Salle A",pausedAt:null,pausedReason:null}));
const step=over=>({notes:true,sent:true,results:false,diagnosis:false,signed:false,...over});
let asked=[];
/** `queue` holds the queue's answer back until it resolves; `progress` is the answer of the steps read. */
function serve({queue=Promise.resolve(),progress=[200,{items:own.map(e=>({patientId:e.patientId,encounterId:e.encounterId,...step()}))}]}={}){
 asked=[];
 globalThis.fetch=async input=>{
  const p=String(input?.url??input).replace("https://hospital.test","");asked.push(p);let r=[200,{items:[],page:0,size:25,total:0}];
  if(/consultation\/queue/.test(p)){await queue;r=[200,{entries:[],assignedPoints:1,hidden:0,truncated:false}];}
  else if(/registry\/proxy\/names/.test(p))r=[200,{items:decodeURIComponent(p.split("ids=")[1]).split(",").map(v=>({patientId:v,legalName:"Synthetic "+v.slice(-2),administrativeSex:"female"}))}];
  else if(/view=progress/.test(p))r=progress;
  return new Response(JSON.stringify(r[1]),{status:r[0],headers:{"content-type":"application/json"}});
 };
}
const wait=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
async function openPage(){
 const {ConsultationsPage}=load("apps/web/components/encounters/ConsultationsPage.tsx");
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>{page.render(React.createElement(ConsultationsPage,{lang:"en",own,ownPhase:"ready",onResume(){},queueHref:"/q"}));});
 return {host,close:async()=>{await act(async()=>page.unmount());host.remove();}};
}

test("30 open consultations: one read for the steps, one for the names, and never a read per row",async()=>{
 serve();const page=await openPage();await wait(150);
 assert.equal(page.host.querySelectorAll("[data-own-consultations] tbody tr").length,30);
 assert.equal(asked.filter(p=>/view=progress/.test(p)).length,1);
 assert.equal(asked.filter(p=>/registry\/proxy\/names/.test(p)).length,1,asked.join(" "));
 for(const each of [/note-index/,/lineage/,/lab\/proxy\/patients/,/registry\/proxy\/read/,/imaging/])assert.ok(!asked.some(p=>each.test(p)),each+" is not asked per row");
 // The hospital's limits (home-rules.ts) are read once and kept for five minutes; they are not part of the page's own reads.
 const limits=asked.filter(p=>/home-settings/.test(p)).length;assert.ok(limits<=1,asked.join(" "));
 assert.ok(asked.length-limits<=6,"at most 6 reads for the whole page: "+asked.join(" "));
 assert.match(page.host.textContent,/Synthetic 07/);assert.match(page.host.textContent,/Tests sent ✓/);assert.doesNotMatch(page.host.textContent,/Some steps could not be read/);
 await page.close();
});

test("the history and the charts wait until the queue has answered, and say they are reading",async()=>{
 let go;serve({queue:new Promise(r=>{go=r;})});const page=await openPage();await wait(40);
 assert.ok(!asked.some(p=>/view=history|consultations\/summary$/.test(p)),asked.join(" "));
 const history=page.host.querySelector("[data-consultation-history]").textContent;
 assert.match(history,/Reading…/);assert.doesNotMatch(history,/no signed consultation|could not be read/);
 go();await wait(120);
 assert.equal(asked.filter(p=>/view=history/.test(p)).length,1);assert.equal(asked.filter(p=>/consultations\/summary$/.test(p)).length,1);
 await page.close();
});

test("steps that could not be read say so and are never drawn as not done",async()=>{
 for(const progress of [[403,{}],[200,{items:own.map(e=>({patientId:e.patientId,encounterId:e.encounterId,...step({sent:null,results:null})}))}]]){
  serve({progress});const page=await openPage();await wait(150);
  assert.match(page.host.textContent,/Some steps could not be read/);assert.match(page.host.textContent,/not read/);
  await page.close();
 }
});

test("the proxy passes the documented answer only, and no query",async()=>{
 const row={patientId:own[0].patientId,encounterId:own[0].encounterId,...step({signed:null})};
 assert.equal(validConsultationProgress({items:[row]}),true);
 assert.equal(validConsultationProgress({items:[{...row,title:"x"}]}),false);
 assert.equal(validConsultationProgress({items:[{...row,notes:"yes"}]}),false);
 assert.equal((await readConsultationProgress(new Request("https://hospital.test/api/clinical/consultations/summary?view=progress&patient=x"))).status,400);
});

const ticketRow=(n,over={})=>({entryId:id("a",n),patientId:id("b",n),encounterId:id("c",n),state:"IN_CONSULTATION",revision:2,triageCaseId:null,startedAt:"2026-12-22T07:00:00Z",pointNameEn:"Room A",pointNameFr:"Salle A",...over});
const answer=(entries,truncated=false)=>new Response(JSON.stringify({entries,assignedPoints:1,hidden:0,truncated}),{status:200,headers:{"content-type":"application/json"}});

test("100 open consultations: all are listed with their names in few reads, and the page says when there are more",async()=>{
 const many=Array.from({length:100},(_,i)=>({...own[0],entryId:id("a",i),patientId:id("b",i),encounterId:id("c",i)}));
 const {ConsultationsPage}=load("apps/web/components/encounters/ConsultationsPage.tsx");
 for(const [lang,ownMore,words] of [["en",true,/The 100 latest are shown; you have more/],["fr",true,/Les 100 plus récentes sont affichées/],["en",false,null]]){
  serve();const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
  await act(async()=>{page.render(React.createElement(ConsultationsPage,{lang,own:many,ownMore,ownPhase:"ready",onResume(){},queueHref:"/q"}));});await wait(150);
  assert.equal(host.querySelectorAll("[data-own-consultations] tbody tr").length,100);
  assert.doesNotMatch(host.querySelector("[data-own-consultations]").textContent,/Name not known|Nom inconnu|Loading name|Chargement/);
  assert.ok(asked.filter(p=>/registry\/proxy\/names/.test(p)).length<=2,"names in at most two reads");
  if(words)assert.match(host.textContent,words);else assert.equal(host.querySelector("[data-more-open]"),null);
  await act(async()=>page.unmount());host.remove();
 }
});

test("the own list keeps the service's word that there are more than it holds",async()=>{
 const {useOwnConsultations}=load("apps/web/components/encounters/OwnConsultations.tsx");
 const Probe=()=>{const o=useOwnConsultations(true);return React.createElement("p",null,o.phase+":"+o.own?.length+":"+o.more);};
 for(const more of [true,false]){
  globalThis.fetch=async()=>answer([ticketRow(1)],more);
  const host=document.createElement("div"),page=createRoot(host);await act(async()=>{page.render(React.createElement(Probe));});await wait(30);
  assert.equal(host.textContent,"ready:1:"+more);await act(async()=>page.unmount());
 }
});

test("Pause and Resume of a consultation a shortened list does not hold: found in the queue, and never called closed",async()=>{
 const {setPause}=load("apps/web/components/encounters/consultation-pause.ts");
 const wanted=id("a",77);let sent=[];
 const serveLists=(ownAnswer,queueAnswer)=>{sent=[];globalThis.fetch=async(input,init)=>{
  const p=String(input?.url??input);
  if((init?.method??"GET")==="POST"){const body=JSON.parse(init.body);sent.push([p,body]);return new Response(JSON.stringify({entryId:wanted,state:"IN_CONSULTATION",revision:body.expectedRevision+1,replay:false}),{status:200,headers:{"content-type":"application/json"}});}
  if(!/consultation\/queue/.test(p))return new Response(JSON.stringify({csrfToken:"c".repeat(43),token:"c".repeat(43)}),{status:200,headers:{"content-type":"application/json"}});
  return /scope=mine/.test(p)?ownAnswer():queueAnswer();};};
 for(const [action,reason] of [["PAUSE","SYNTHETIC blood test"],["RESUME",null]]){
  serveLists(()=>answer([ticketRow(1)],true),()=>answer([ticketRow(1),ticketRow(77,{revision:5})]));
  const {outcome}=await setPause(wanted,action,reason,null);
  assert.equal(sent.length,1,action+" was sent");assert.equal(sent[0][1].action,action);assert.equal(sent[0][1].expectedRevision,5);assert.equal(outcome.kind,"done");
 }
 // Found nowhere, but the list was a shortened one: nothing is sent and it is not called closed.
 serveLists(()=>answer([ticketRow(1)],true),()=>answer([ticketRow(1)]));
 assert.equal((await setPause(wanted,"PAUSE","x",null)).outcome.kind,"unread");assert.equal(sent.length,0);
 // The whole list does not hold it: it is closed.
 serveLists(()=>answer([ticketRow(1)]),()=>answer([]));
 assert.equal((await setPause(wanted,"PAUSE","x",null)).outcome.kind,"gone");assert.equal(sent.length,0);
});
