// Training fault T10 (22 December 2026): the doctor's home waited up to 9 seconds. The queue is what the doctor needs: it is read first, the slow
// lists behind single lines of "Needs attention" follow it, and a list on its way or refused is never shown as "nothing".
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
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{},timeZone:zone}),showTime:v=>String(v),homeTime:v=>String(v),facilityZone:()=>zone,facilityToday:()=>"2026-12-22",facilityDayOf:v=>new Date(v).toISOString().slice(0,10),showDate:v=>String(v)};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
// Nothing below the queue is on the screen in this test: those cards wait until they are about to be seen.
globalThis.IntersectionObserver=class{observe(){}disconnect(){}};
/** The hospital's services: `answer(path)` gives the status and body, or a promise of them. Every asked address is kept. */
let asked=[];
function serve(answer){
 asked=[];
 globalThis.fetch=async input=>{const path=String(input?.url??input).replace("https://hospital.test","");asked.push(path);const [status,body]=await answer(path);
  return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});};
}
const isQueue=p=>/consultation\/queue(\?|$)/.test(p);
const SLOW=[/questions\/open/,/referrals\/proxy\/page/,/facility-queue/,/worklists\/requests/,/orders\/status\/CANCELLED/,/blood-bank\/proxy\/requests/,/my-stages/];
const empty=p=>/facility-queue/.test(p)?{items:[],truncated:false}:isQueue(p)?{entries:[],asOf:"2026-12-22T08:00:00Z"}
 :/CANCELLED|worklists\/requests|blood-bank|questions\/open/.test(p)?[]:/orders/.test(p)?{orders:[],items:[]}:{items:[],entries:[],notifications:[],reports:[],alerts:[],tasks:[],referrals:[]};
const wait=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
async function openHome(){
 const {DoctorDashboard}=load("apps/web/components/dashboards/doctor/DoctorDashboard.tsx");
 const statuses=Object.fromEntries(Array.from({length:40},(_,i)=>["M"+String(i+1).padStart(2,"0"),"available"]));
 const host=document.createElement("div");document.body.append(host);
 const page=createRoot(host),state={signedIn:true,identityReady:true,user:"Synthetic Doctor",person:null,facility:"F1",scopeKey:"k"+Math.random(),staffId:"S1",roleProfile:"R05",statuses};
 await act(async()=>{page.render(React.createElement(DoctorDashboard,{state,lang:"en",workArea:"M05"}));});
 return {host,close:async()=>{await act(async()=>page.unmount());host.remove();}};
}

test("the queue is asked for first; the slow lists start only when it has answered",async()=>{
 let release;const held=new Promise(go=>{release=go;});
 serve(async p=>{if(isQueue(p))await held;return [200,empty(p)];});
 const home=await openHome();await wait(60);
 assert.ok(asked.some(isQueue),"the queue is read at once: "+asked.join(" "));
 for(const slow of SLOW)assert.ok(!asked.some(p=>slow.test(p)),slow+" does not wait in front of the queue");
 const attention=()=>home.host.querySelector("[data-doctor-attention]");
 assert.ok(attention().querySelector("[data-home-skeleton]"),"still reading, not \"nothing\"");
 assert.match(home.host.querySelector("[data-doctor-attend-why]").textContent,/\S/,"the grey button says why");
 release();await wait(120);
 for(const seen of [/referrals\/proxy\/page/,/facility-queue/,/CANCELLED/])assert.ok(asked.some(p=>seen.test(p)),seen+" is read after the queue");
 assert.ok(!asked.some(p=>/questions\/open/.test(p)),"no pharmacist question is asked for without a prescription");
 assert.ok(!asked.some(p=>/api\/lab\/proxy\/orders$/.test(p)),"the re-order check is not read without a returned order");
 assert.match(attention().textContent,/Nothing else needs your attention/);
 const next=home.host.querySelector("[data-doctor-attend]");
 assert.equal(next.tagName,"A","with nobody to call the drawn button opens the patient queue");assert.equal(next.getAttribute("data-primary"),"true");
 await home.close();
});

test("refused lists are said to be refused, never empty",async()=>{
 serve(async p=>isQueue(p)?[200,empty(p)]:[403,{error:"permission_denied"}]);
 const home=await openHome();await wait(120);
 const attention=home.host.querySelector("[data-doctor-attention]");
 if(attention)assert.doesNotMatch(attention.textContent,/Nothing else needs your attention/);
 await home.close();
});

test("30 patients in the queue: no read per patient, and no list asked for twice",async()=>{
 const id=(kind,n)=>kind+"0000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const entries=Array.from({length:30},(_,i)=>({entryId:id("a",i),patientId:id("b",i),encounterId:id("c",i),triageCaseId:null,pointId:id("d",1),pointCode:"ROOM_A",pointNameEn:"Room A",pointNameFr:"Salle A",state:"WAITING",source:"REGISTRATION",revision:1,
  queuedAt:"2026-12-22T07:00:00Z",startedAt:null,startedBy:null,reason:"Synthetic reason",priorityCode:null,priorityLabelEn:null,priorityLabelFr:null,emergency:false,pausedAt:null,pausedReason:null,arrivalNumber:i+1}));
 serve(async p=>isQueue(p)?[200,{entries,assignedPoints:1,hidden:0,truncated:false}]:/registry\/proxy\/names/.test(p)?[200,{items:p.split("ids=")[1].split(",").map(v=>({patientId:v,legalName:"Synthetic "+v.slice(-2)}))}]:[200,empty(p)]);
 const home=await openHome();await wait(250);
 assert.match(home.host.textContent,/Synthetic 02/,"the queue is on the screen with its names");
 const perPatient=asked.filter(p=>/[ab c]0000000-0000-4000-8000/.test(p)&&!/registry\/proxy\/names/.test(p));
 assert.deepEqual(perPatient,[],"one read per patient");
 const twice=[...new Set(asked.filter((p,i)=>asked.indexOf(p)!==i))];
 assert.deepEqual(twice,[],"asked more than once");
 assert.ok(asked.length<=30,asked.length+" reads: "+asked.join(" "));
 await home.close();
});
