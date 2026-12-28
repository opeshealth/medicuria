// Training fault T29 (22 December 2026): the hospital director's home showed "This page could not be shown".
// Cause: the browser knows today's date before the hospital profile (its time zone) has arrived, and the page worked out "yesterday" with an
// empty time zone, which Intl refuses with a RangeError. The page must open with the profile missing, with empty lists and with refused reads.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/management"});
for(const k of ["window","document","HTMLElement","Element","Node","Event","MouseEvent"])globalThis[k]=dom.window[k]??dom.window;
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React;
/** The time zone the profile gives; null until it has been read. */
let zone=null;
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(dom.window.location.search),usePathname:()=>"/workforce/management"};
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
async function open(status,body){
 globalThis.fetch=async()=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
 const {DirectorWorkspace}=load("apps/web/components/analytics/director/DirectorWorkspace.tsx");
 const host=document.createElement("div");document.body.append(host);
 const page=createRoot(host),state={signedIn:true,identityReady:true,user:"Synthetic Director",person:null,facility:"F1",scopeKey:"k",staffId:"S1",roleProfile:"R38",statuses:{M28:"available",M24:"available"}};
 await act(async()=>{page.render(React.createElement(DirectorWorkspace,{state}));});
 await act(async()=>{await new Promise(r=>setTimeout(r,30));});
 const text=host.textContent;await act(async()=>page.unmount());host.remove();
 return text;
}
for(const [z,when] of [[null,"before the hospital profile is read"],["Africa/Douala","with the hospital's time zone"]])
 for(const [status,body,what] of [[200,{items:[]},"empty lists"],[200,{},"answers without a list"],[403,{error:"permission_denied"},"refused reads"],[503,{},"services that are off"]])
  test("the director's home opens "+when+", "+what,async()=>{
   zone=z;const text=await open(status,body);
   assert.match(text,/Synthetic Director/);assert.match(text,/Waiting for your decision/);
   if(status!==200)assert.doesNotMatch(text,/Nothing is waiting for your decision|Nothing\./,"a list that was not read never looks empty");
  });
test("a day without a known time zone has no start, and never throws",()=>{
 const {dayStart}=load("apps/web/components/analytics/director/DirectorWorkspace.tsx");
 assert.equal(dayStart("2026-12-22",""),"");assert.equal(dayStart("2026-12-22",null),"");
 assert.equal(dayStart("2026-12-22","Africa/Douala"),"2026-12-21T23:00:00.000Z");
});
/** Opens one page of the workspace with its own answers: `answers(address, how many times it was asked)` gives [status, body]. */
async function visit(query,answers,{profile="R38",statuses={},ms=40}={},look=h=>h.textContent){
 zone="Africa/Douala";const asked=[];dom.window.history.replaceState(null,"","/workforce/management"+query);
 globalThis.fetch=async url=>{const at=String(url);asked.push(at);const [status,body]=answers(at,asked.filter(x=>x===at).length);return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});};
 const {DirectorWorkspace}=load("apps/web/components/analytics/director/DirectorWorkspace.tsx");
 const host=document.createElement("div");document.body.append(host);
 const page=createRoot(host),state={signedIn:true,identityReady:true,user:"Synthetic Director",person:null,facility:"F1",scopeKey:"k",staffId:"S1",roleProfile:profile,statuses:{M28:"available",M24:"available",...statuses}};
 await act(async()=>{page.render(React.createElement(DirectorWorkspace,{state}));});
 await act(async()=>{await new Promise(r=>setTimeout(r,ms));});
 const out=look(host);await act(async()=>page.unmount());host.remove();dom.window.history.replaceState(null,"","/workforce/management");
 return {out,asked};
}
test("a first answer that does not come is asked for once more by itself, and the page then shows no fault",async()=>{
 const {out,asked}=await visit("?view=followup",(at,n)=>at.includes("governance/actions")&&n===1?[503,{error:"operations_unavailable"}]:[200,{items:[]}],{ms:1100});
 assert.equal(asked.filter(x=>x.includes("governance/actions")).length,2);
 assert.match(out,/No action given/);assert.doesNotMatch(out,/did not answer|could not be read/);
});
test("one part that stays silent does not hide the rest: the page says so once, with Try again",async()=>{
 const {out}=await visit("?view=quality",at=>at.includes("governance/complaints")?[503,{error:"operations_unavailable"}]:[200,at.includes("incidents")?{incidents:[]}:{items:[]}],{ms:1100});
 assert.match(out,/did not answer in time\. The rest is shown/);assert.match(out,/Try again/);
 assert.match(out,/The complaints could not be read/);assert.match(out,/No incident reported/);
});
test("a new hospital: no department and no level of a cupboard are said with who adds them",async()=>{
 const empty=()=>[200,{items:[]}];
 assert.match((await visit("?view=departments",empty)).out,/No department recorded yet\. Human Resources adds them/);
 assert.match((await visit("?view=supplies",at=>[200,at.includes("par-levels")?[]:{items:[]}])).out,/No level is set for a ward cupboard yet/);
});
test("a record opened while its list did not come is not said to be missing",async()=>{
 const {out}=await visit("?view=quality&part=complaint&key=c1",at=>at.includes("governance/complaints")?[503,{error:"operations_unavailable"}]:[200,{items:[]}],{ms:1100});
 assert.match(out,/The complaints could not be read/);assert.doesNotMatch(out,/not in the list read/);
});
test("the deputy's home asks for no list that the job may not read, and shows no fault for it",async()=>{
 const {out,asked}=await visit("",at=>at.includes("/statistics/")?[403,{error:"forbidden"}]:[200,at.includes("emergency-status")?{level:"NORMAL"}:{items:[]}],
  {profile:"R38D",statuses:{"read.hospitalIncidents":"role","read.stockItems":"role","read.billing":"role",M22:"role",M13:"role"}});
 assert.ok(!asked.some(x=>/incidents\/proxy|par-levels|proxy\/shifts|stores\/reports|pharmacy/.test(x)),asked.join("\n"));
 assert.doesNotMatch(out,/Not read|could not be read|Open safety matters|last 5 days/);assert.match(out,/Waiting for your decision/);
});
