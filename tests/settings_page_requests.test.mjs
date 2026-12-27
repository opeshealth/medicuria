// What the control panel reads when it opens: the page is mounted for real, with the forms of other files left empty, and each request is counted.
import test,{after} from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,statSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),app=createRequire(path.join(root,"apps/web/package.json")),ts=app("typescript"),{JSDOM}=createRequire(import.meta.url)("jsdom");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/settings"});
for(const k of ["window","document","HTMLElement","Element","Node","Event","CustomEvent","MouseEvent","localStorage","sessionStorage"])Object.defineProperty(globalThis,k,{value:k==="window"?dom.window:dom.window[k],configurable:true,writable:true});
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;dom.window.HTMLElement.prototype.scrollIntoView=()=>{};
const React=app("react"),{createRoot}=app("react-dom/client"),h=React.createElement;
const FC=path.join(root,"apps/web/components/facility-configuration"),LIB=path.join(root,"apps/web/lib/facility-configuration");
const register=JSON.parse(readFileSync(path.join(LIB,"facility-settings.json"),"utf8"));
const native=new Map();
for(const f of ["app-shell/workforce-routes.mjs","facility-configuration/setting-rights.mjs"])native.set(path.join(root,"apps/web/lib",f),await import(pathToFileURL(path.join(root,"apps/web/lib",f)).href));
let asked=[],wholeRegister=0,answers=null;
globalThis.fetch=async url=>{asked.push(String(url));await new Promise(r=>setTimeout(r,5));
 const own=answers?.(String(url));if(own)return {ok:own.status===200,status:own.status,headers:{get:()=>null},json:async()=>own.body};
 return {ok:true,status:200,headers:{get:()=>null},json:async()=>/\/modules$/.test(url)?{modules:[]}:/facility-profile$/.test(url)?{configured:false,version:0,values:{}}:/\/items|\/history/.test(url)?[]:{settings:[],canEdit:false}};};
const empty=new Proxy({__esModule:true},{get:(o,k)=>k in o?o[k]:k==="then"?undefined:()=>null});
/** Parts with reads of their own that have their own tests; the overview is counted by its name. */
const LEFT=/(ConsultationPoints|ArrivalQuestions|HospitalAreasEditor|FirstDayLink|GovernanceSettingsForm|HierarchySection|DirectorExtras|control-panel\/(Overview|Modules|Server|Backups|Links|Workflows|History))$/;
const cache=new Map();
function load(file){
 if(native.has(file))return native.get(file);
 if(file.endsWith("facility-settings.json")&&file.startsWith(LIB))wholeRegister++;
 if(file.endsWith(".json"))return JSON.parse(readFileSync(file,"utf8"));
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const need=name=>{
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>h("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(LEFT.test(name))return empty;
  if(!name.startsWith("."))return app(name);
  if(name.endsWith("/viewer-access"))return {useMayChange:()=>true,useMayRead:()=>true,mayRead:()=>true,ViewerAccess:React.createContext(null)};
  if(name.endsWith("/lang-sync"))return {useShellLanguage:()=>["en",()=>{}]};
  if(name.endsWith("/CurrentStaff"))return {useCurrentStaff:()=>"H1"};
  if(name.endsWith("/use-work"))return {useMayWork:()=>()=>false,readAuthorities:async()=>[]};
  if(name.endsWith("/control-panel/forms"))return {SETTING_FORMS:{}};
  if(name.endsWith("/dashboards/kit"))return new Proxy({__esModule:true},{get:(o,k)=>k in o?o[k]:k==="useInFrontConfirm"?()=>null:({children,message,open,action})=>open===false?null:h("div",{"data-kit":String(k)},message,children,action)});
  const at=path.resolve(path.dirname(file),name);
  return load([at,at+".ts",at+".tsx",at+".mjs",at+"/index.ts",at+"/index.tsx"].find(x=>existsSync(x)&&statSync(x).isFile())??at);
 };
 new Function("require","module","exports",out)(need,module,module.exports);return module.exports;
}
const {SettingsArea}=load(path.join(FC,"SettingsArea.tsx"));
// The forms are left out here, so a row that has one shows no button; it can be changed all the same.
const {FORM_KEYS}=load(path.join(LIB,"setting-forms.ts"));
const wait=ms=>React.act(()=>new Promise(r=>setTimeout(r,ms)));
let page=null;
async function open(query,ms=150){
 if(page)await React.act(()=>page.unmount());
 asked=[];wholeRegister=0;dom.window.history.replaceState(null,"","/workforce/settings"+query);
 page=createRoot(document.getElementById("root"));
 await React.act(async()=>{page.render(h(SettingsArea,{tree:{nodes:[]},locale:"en",reloadKey:0}));});
 await wait(ms);
}
async function type(text){
 const box=document.querySelector("input[type=search]");
 await React.act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(box,text);box.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
}
const twice=()=>asked.filter((u,i)=>asked.indexOf(u)!==i);
const cards=()=>[...document.querySelectorAll("[data-setting-key]")].map(e=>e.dataset.settingKey);
const APPROVALS=/print\/templates$|clearance-policies$|M29\/items|M31\/items|M31\/facility-settings$|hospital-settings\/proxy\/workflow-rules$|operations\/proxy\/facility-settings\/proposals$|pharmacy\/proxy\/second-person$/,FEW=/\/modules$/;
// The other services whose changes can wait for a second person: the overview counts them too.
const WAITING=/(?:analytics|hr|nutrition|privacy)\/proxy\/facility-settings$|programmes\/proxy\/facility-settings\/proposals$|lab\/proxy\/lab-settings$|specialty\/proxy\/config$|beds\/proxy\/ward-observation-settings$|observation-governance\/device-verification$|(?:insurance|referrals)\/proxy\/register-settings$|(?:privacy|referrals)\/proxy\/evidence\/settings$|patient-portal\/proxy\/admin\/settings$|M21\/procurement\/policy$|M27\/authority-evidence\/settings$|M31\/signing-settings$/;
after(()=>{dom.window.close();});

test("the page opens without the whole register, and reads only what the overview shows",async()=>{
 await open("");
 assert.equal(wholeRegister,0);assert.deepEqual(twice(),[]);
 assert.ok(asked.length&&asked.every(u=>APPROVALS.test(u)||WAITING.test(u)),asked.join("\n"));
});
test("a section reads its own settings and nothing of another, each address once",async()=>{
 for(const [section,module] of [["billing","M19"],["clinical","M11"],["users","M24"]]){
  await open(`?section=${section}&area=${module}`);
  const own=new Set(register.filter(s=>s.module===module).map(s=>s.web.read).filter(Boolean));
  assert.ok(cards().length>5,module);
  // On a slow computer the count of approvals has started already; it has reads of its own.
  assert.deepEqual(twice().filter(u=>!APPROVALS.test(u)),[],module);
  const other=asked.filter(u=>!own.has(u)&&!FEW.test(u)&&!APPROVALS.test(u)&&!WAITING.test(u)&&!(section==="billing"&&/facility-profile/.test(u)));
  // Lists behind the boxes of a setting on screen are asked for by that setting.
  const behind=new Set(JSON.stringify(register.filter(s=>s.module===module)).match(/\/api\/[^"]+/g));
  assert.deepEqual(other.filter(u=>!behind.has(u)),[],module);
 }
});
test("the number of changes awaiting approval is still read, a moment after the section",async()=>{
 await open("?section=clinical&area=M11");
 // Workflow rules are also read by the section itself; the list of changes to approve is not.
 assert.ok(!asked.some(u=>/M29\/items/.test(u)));
 await wait(1700);
 assert.ok(asked.some(u=>/M29\/items/.test(u)));
});
test("a search waits for the typing to stop, shows a first part, and asks no address twice",async()=>{
 await open("");asked=[];
 for(const part of ["p","pa","pay","paym","payment"])await type(part);
 assert.equal(asked.length,0);
 await wait(700);
 assert.equal(cards().length,20);assert.deepEqual(twice(),[]);
 const first=asked.length;
 await type("payment before");await wait(700);
 assert.deepEqual(twice(),[],"what the first words already read is kept");
 assert.ok(first<=20);
 await type("zzqxv");await wait(700);
 assert.deepEqual(cards(),[]);assert.match(document.body.textContent,/No setting matches/);
});
test("each setting says where and since when it counts",async()=>{
 await open("?section=clinical&area=M11");
 const lines=[...document.querySelectorAll("[data-setting-effect]")];
 assert.equal(lines.length,cards().length);
 for(const l of lines){assert.match(l.textContent,/^.+ · counts /);assert.equal(l.closest("div").querySelector("dt").textContent,"Takes effect in");assert.ok(l.querySelector("a[href^='/workforce']"),l.textContent);}
});
const headings=()=>[...document.querySelectorAll("#m29-tab h3")].map(e=>e.textContent);
const press=text=>React.act(async()=>{[...document.querySelectorAll("button")].find(b=>b.textContent.includes(text)).click();});
test("a long module is headed by its topics and drawn forty rows at a time",async()=>{
 await open("?section=billing&area=M19");
 const all=register.filter(s=>s.module==="M19"),drawn=cards();
 assert.equal(drawn.length,40);const first=all.filter(s=>s.topic).sort((a,b)=>a.topic[2]-b.topic[2])[0].topic[0];assert.match(headings()[0].slice(first.length),/^ \d+$/);assert.ok(headings()[0].startsWith(first));
 await press("Show 40 more");assert.equal(cards().length,80);assert.deepEqual(cards().slice(0,40),drawn);
 await press("more");assert.equal(cards().length,all.length);assert.deepEqual([...cards()].sort(),all.map(s=>s.key).sort());
 assert.deepEqual(headings().map(x=>x.replace(/ \d+$/,"")),[...new Set(all.filter(s=>s.topic).sort((a,b)=>a.topic[2]-b.topic[2]).map(s=>s.topic[0]))]);
});
test("in each group what the reader can change stands first, and what is hidden from the job last",async()=>{
 const mine=register.filter(s=>s.module==="M19"&&s.web.module).slice(3,60).map(s=>s.web.module),denied=register.find(s=>s.module==="M19"&&s.web.read&&!s.web.module).web.read;
 answers=url=>url===denied?{status:403,body:null}:mine.some(m=>m.base===url)?{status:200,body:{canEdit:true,settings:mine.map(m=>({key:m.key,type:"INTEGER",labelEn:"x",labelFr:"x",value:1,default:1,min:0,max:1,locked:[],version:1}))}}:null;
 try{
  await open("?section=billing&area=M19");await press("Show 40 more");
  let hidden=0,usable=0;
  for(const group of document.querySelectorAll("#m29-tab ul")){
   const ranks=[...group.children].map(li=>{const key=li.querySelector("[data-setting-key]").dataset.settingKey,s=register.find(x=>x.key===key);
    return s.web.read===denied?(hidden++,2):FORM_KEYS.has(key)||li.querySelector("[role=switch],input,[aria-haspopup=dialog]")?(usable++,0):1;});
   assert.deepEqual(ranks,[...ranks].sort((a,b)=>a-b));
  }
  assert.ok(hidden&&usable,hidden+" "+usable);
 }finally{answers=null;}
});
test("a setting of a part that is not installed on this server says so; a service that does not answer is still a failed read",async()=>{
 const row=key=>document.querySelector(`[data-setting-key="${key}"]`);
 for(const [url,key,area] of [["/api/privacy/proxy/evidence/settings","m32.evidence.issuers","M32"],["/api/referrals/proxy/evidence/settings","m16.evidence.issuers","M16"]]){
  const section=load(path.join(FC,"text.ts")).SECTION_OF[area];
  for(const code of ["evidence_issuer_not_configured","database_unavailable"]){
   answers=u=>u===url?{status:503,body:{error:code}}:null;
   try{
    await open(`?section=${section}&area=${area}`);
    const text=row(key).textContent,alarm=row(key).querySelector("[role=alert]");
    if(code==="database_unavailable"){assert.match(text,/Not loaded/);assert.ok(alarm);}
    else{assert.match(text,/Not set up on this server/);assert.doesNotMatch(text,/Not loaded|Try again/);assert.equal(alarm,null);}
   }finally{answers=null;}
  }
 }
});
