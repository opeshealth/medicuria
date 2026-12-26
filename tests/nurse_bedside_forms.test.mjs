// The nurse's forms on the ward, pressed as a nurse presses them: a care plan written and published in one press, and an incident known by its number.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/nurse"});
for(const k of ["document","HTMLElement","HTMLDialogElement","Element","Node","Event","MouseEvent","CustomEvent"])if(dom.window[k])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const P="b0000000-0000-4000-8000-000000000001",V="c0000000-0000-4000-8000-000000000001";
const MINE="d0000000-0000-4000-8000-000000000001",OTHER="d0000000-0000-4000-8000-000000000009",INC="e0000000-0000-4000-8000-000000000001";
const cache=new Map();
const load=relative=>{
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name.startsWith("react-dom"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/nurse"};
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
};
/** One stay that already holds a colleague's draft, listed after the plan of these tests: only the answer of the service says which plan is mine. */
function serve({secondPerson=false}={}){
 const sent=[];let status="DRAFT",version=1,content={};
 globalThis.fetch=async(input,init={})=>{
  const p=String(input?.url??input).replace("https://hospital.test",""),method=init.method??"GET",body=init.body?JSON.parse(init.body):null;let r={items:[]};
  if(method==="POST")sent.push({p,body});
  if(method==="POST"&&/encounters\/[^/]+\/care-plans$/.test(p)){content=body.content;r={planId:MINE,revision:1,version,status,replay:false};}
  else if(method==="POST"&&/\/publish$/.test(p)){status="ACTIVE";version=2;r={planId:MINE,revision:1,version,status,replay:false};}
  else if(/encounters\/[^/]+\/care-plans$/.test(p))r={carePlans:[{planId:MINE,status,version},{planId:OTHER,status:"DRAFT",version:7}]};
  else if(/care-plans\/[^/]+$/.test(p)){const own=p.includes(MINE);r={planId:own?MINE:OTHER,status:own?status:"DRAFT",version:own?version:7,latestRevision:1,approvedRevision:null,secondPerson,revisions:[{revision:1,status:"PROPOSED",content}]};}
  else if(/incident/.test(p))r={incidents:[{incidentId:INC,number:12,category:"FALL",severity:"NONE",status:"REPORTED",description:"Slipped near the bed",place:"Bed 4",occurredAt:"2026-12-24T08:00:00Z",reportedAt:"2026-12-24T08:10:00Z"}]};
  return new Response(JSON.stringify(r),{status:200,headers:{"content-type":"application/json"}});
 };
 return sent;
}
const settle=()=>act(async()=>{for(let i=0;i<25;i++)await new Promise(r=>setTimeout(r,2));});
async function page(element,work){const rootEl=createRoot(document.getElementById("root"));try{await act(async()=>rootEl.render(element));await settle();await work();}finally{await act(async()=>rootEl.unmount());}}
const type=(id,v)=>act(async()=>{const e=document.getElementById(id),proto=e.tagName==="TEXTAREA"?dom.window.HTMLTextAreaElement:dom.window.HTMLInputElement;Object.getOwnPropertyDescriptor(proto.prototype,"value").set.call(e,v);e.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
const press=async sel=>{const e=document.querySelector(sel);assert.ok(e,"no button "+sel);await act(async()=>e.click());await settle();};
const carePlan=()=>h(load("apps/web/components/nursing/NurseCarePlanForm.tsx").NurseCarePlanForm,{patientId:P,encounterId:V});
const write=async goal=>{await press("[data-nurse-care-plan-new]");await type("cp-problem","Risk of falls");if(goal)await type("cp-goal",goal);};

test("Care plan: one press writes the plan and publishes that same plan, not a colleague's",async()=>{
 const sent=serve();
 await page(carePlan(),async()=>{
  await write("No fall this week");await press("[data-nurse-care-plan-create-publish]");
  assert.deepEqual(sent.map(x=>x.p.replace(/^.*\/proxy\//,"")),["encounters/"+V+"/care-plans","care-plans/"+MINE+"/publish"]);
  assert.equal(sent[1].body.expectedVersion,1);assert.notEqual(sent[0].body.commandId,sent[1].body.commandId);
 });
});
test("Care plan: a hospital that asks for a second person keeps the plan a draft",async()=>{
 const sent=serve({secondPerson:true});
 await page(carePlan(),async()=>{
  await write("No fall this week");await press("[data-nurse-care-plan-create-publish]");
  assert.equal(sent.length,1);assert.match(document.body.textContent,/A draft waits for a second nurse/);
 });
});
test("Care plan: a plan with neither goal nor action is not sent for publishing",async()=>{
 const sent=serve();
 await page(carePlan(),async()=>{await write("");await press("[data-nurse-care-plan-create-publish]");assert.equal(sent.length,0);assert.match(document.body.textContent,/Write a goal or what nurses do/);});
});
test("Incident: the place starts empty and no internal code of the record is shown",async()=>{
 serve();const m=load("apps/web/components/dashboards/nurse/NurseIncidents.tsx");
 await page(h("div",null,h(m.IncidentReportForm,{lang:"en"}),h(m.IncidentReportsList,{lang:"en",scope:"mine",reloadKey:0})),async()=>{
  await press("[data-nurse-report-incident]");
  const where=document.getElementById("inc-where");assert.equal(where.tagName,"INPUT");assert.equal(where.value,"");
  assert.match(document.body.textContent,/IN-12/);assert.match(document.body.textContent,/Bed 4/);assert.ok(!document.body.textContent.includes(INC));
 });
});
