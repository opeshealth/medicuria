// The parts of the consultation page that need the same list ask for it once (owner, 26 December 2026). Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/consultation",pretendToBeVisual:true});
for(const k of ["document","HTMLElement","HTMLDialogElement","Element","Node","Event","MouseEvent","CustomEvent"])if(dom.window[k])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=f=>setTimeout(f,0);
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
globalThis.IntersectionObserver=class{observe(){}disconnect(){}};
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name.startsWith("react-dom"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/consultation"};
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
let asked=[];
function serve(answer){
 asked=[];
 globalThis.fetch=async input=>{const p=String(input?.url??input).replace("https://hospital.test","");asked.push(p);const [status,body]=await answer(p);
  return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});};
}
const wait=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
const P="b0000000-0000-4000-8000-000000000001",V="c0000000-0000-4000-8000-000000000001",OLD="c0000000-0000-4000-8000-000000000002";
const rx=(n,encounterId)=>({orderId:"d0000000-0000-4000-8000-00000000000"+n,patientId:P,encounterId,medication:"Synthetic medicine "+n,status:"AUTHORIZED",dose:"1",doseUnit:"TABLET"});
const RX=[rx(1,V),rx(2,OLD),rx(3,OLD),rx(4,OLD)];
const hospital=p=>/patientOrders/.test(p)?[200,{items:RX}]
 :/\/dispenses$/.test(p)?[200,{dispenses:[{dispenseId:"e1",status:"HANDED_OVER",quantity:"9",unit:"TABLET",handedOverAt:"2026-12-24T09:00:00Z"}]}]
 :/observations\?code=HEART_RATE/.test(p)?[200,{data:{observations:[{id:"o1",code:"HEART_RATE",value:"81",unit:"/min",measuredAt:"2026-12-24T08:00:00Z",status:"VERIFIED"}]}}]
 :/allergies\/proxy\/summary/.test(p)?[200,{patientId:P,assessmentState:"NO_KNOWN_ALLERGIES",entries:[]}]
 :/note-index/.test(p)?[200,{data:{notes:[]}}]:/lineage|diagnoses\/proxy\/patient/.test(p)?[200,{diagnoses:[]}]
 :/config\/TEST/.test(p)?[200,{versions:[]}]:/practitioners\/all/.test(p)?[200,{practitioners:[]}]
 :/lab\/proxy\/patients/.test(p)?[200,{orders:[]}]:/names\?ids/.test(p)?[200,{items:[{patientId:P,legalName:"SYNTHETIC One",dateOfBirth:"1990-01-01"}]}]:[200,{items:[]}];
/** The consultation page as the doctor opens it: `show` changes the view. */
async function openChart(answer=hospital){
 serve(async p=>answer(p));
 const Chart=load("apps/web/components/consultation/ConsultationOverview.tsx").default;
 const host=document.createElement("div");document.body.append(host);const at=createRoot(host);
 const show=view=>act(async()=>{at.render(h(Chart,{patientId:P,encounterId:V,locale:"en",page:{view,setView(){},triage:null,triageRead:null,noTests:{on:false,set(){}},onUnsent(){}}}));});
 await show("one");await wait(250);
 return {host,show,close:async()=>{await act(async()=>at.unmount());host.remove();}};
}
const times=address=>asked.filter(p=>p===address).length;
const STAFF="/api/diagnoses/proxy/practitioners/all",TESTS="/api/lab/proxy/config/TEST";

test("the staff register and the laboratory test list are asked for once, and no list is asked for twice",async()=>{
 const chart=await openChart();
 assert.equal(times(STAFF),1);assert.equal(times(TESTS),1);
 assert.deepEqual(asked.filter((p,i)=>asked.indexOf(p)!==i),[],"asked more than once");
 await chart.close();
 const later=await openChart();
 assert.equal(times(STAFF),1,"nothing is kept: the next chart reads again");assert.equal(times(TESTS),1);
 await later.close();
});

test("one answer reaches every part: the test can be ordered, and a list that failed is said",async()=>{
 const list=[{testCode:"FBC",status:"ACTIVE",display:"Synthetic blood count",requiredAnalytes:["HB"]}];
 const labCard=host=>host.querySelector("[data-pick=lab]").textContent;
 const good=await openChart(p=>p===TESTS?[200,{versions:list}]:hospital(p));
 assert.match(labCard(good.host),/FBC|Synthetic blood count/);await good.close();
 const bad=await openChart(p=>p===TESTS?[503,{}]:hospital(p));
 assert.doesNotMatch(labCard(bad.host),/FBC|Synthetic blood count/);assert.equal(times(TESTS),1);
 // A slow service is asked once more by itself (lib/read-again.mjs), for all parts together; only then the failure is said.
 await wait(1000);assert.equal(times(TESTS),2);
 assert.match(labCard(bad.host),/could not/i,"said, never an empty list");await bad.close();
});
