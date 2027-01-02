// Modules in the control panel (drawing 23): the facts agree with the catalogue and the service, and a switch is sent once, refused in words and never guessed.
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import path from "node:path";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import * as facts from "../apps/web/lib/facility-configuration/module-facts.ts";
import {moduleLabel} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const {NEEDS,dependents,moduleState,outcome,readSwitches,refusal,safetyWarning,stops,takesEffect}=facts;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const copy=JSON.parse(read("services/staff-signin/src/main/resources/module-permissions.json")).modules,ids=copy.map(m=>m.id);
const register=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));

test("every module that can be switched off says in both languages what stops",()=>{
 assert.equal(ids.length,41);
 for(const m of copy.filter(m=>!m.alwaysOn)){const en=stops(m.id,"en"),fr=stops(m.id,"fr");assert.ok(en&&fr&&en!==fr,m.id);assert.doesNotMatch(en+fr,/\bM\d\d\b|-core/,m.id);}
 for(const id of ["M07","M08","M09","M15"])assert.ok(safetyWarning(id,"en")&&safetyWarning(id,"fr"),id);
 assert.equal(safetyWarning("M23","en"),null);
});
test("switching off allergies, prescribing or giving medicines says the harm and what to do meanwhile",()=>{
 for(const [id,en,fr] of [["M07",/given a medicine they are allergic to/,/auquel il est allergique/],["M08",/harmful medicine can no longer be stopped/,/dangereux ne peut plus être arrêté/],["M09",/miss a dose or get it twice/,/manquer une dose ou la recevoir deux fois/]]){
  assert.match(safetyWarning(id,"en"),en);assert.match(safetyWarning(id,"en"),/on paper until/);assert.match(safetyWarning(id,"fr"),fr);assert.match(safetyWarning(id,"fr"),/sur papier jusqu/);
 }
});
test("every answer of the service has its own words in both languages",()=>{
 const said=[[409,"stale_revision"],[409,"module_always_on"],[409,"idempotency_conflict"],[422,"reason_required"],[422,"nothing_changed"],[503,"unavailable"],[503,"not_configured"]];
 for(const l of ["en","fr"]){const words=said.map(([s,c])=>refusal(s,c,l));assert.equal(new Set(words).size,said.length);for(const w of words)assert.doesNotMatch(w,/^(The server refused|Le serveur a refusé)/);}
});
test("the needs name real modules and make no circle",()=>{
 for(const [id,needs] of Object.entries(NEEDS))for(const n of [id,...needs])assert.ok(ids.includes(n),n);
 for(const id of ids)assert.ok(!dependents(id,ids).some(d=>dependents(d,ids).includes(id)),id);
});
test("a module also names those that lose a part through another one",()=>{
 assert.deepEqual(dependents("M08",ids).sort(),["M09","M13"]);
 assert.ok(dependents("M04",ids).includes("M09"));assert.deepEqual(dependents("M25",ids),[]);
});
test("a service that is not watched, or could not be asked, is never called running",()=>{
 const probes=[{name:"nutrition-core",up:false},{name:"clinical-core",up:true}];
 assert.equal(moduleState(true,"clinical",probes),"running");assert.equal(moduleState(true,"nutrition",probes),"down");
 assert.equal(moduleState(true,"hr",probes),"unknown");assert.equal(moduleState(true,"clinical",null),"unknown");assert.equal(moduleState(false,"nutrition",probes),"off");
});
test("the server watch knows the service of every module",()=>{
 const probes=[...read("deploy/synthetic/backup/server-health.yml").matchAll(/name: ([a-z0-9-]+),/g)].map(m=>({name:m[1],up:true}));
 for(const m of copy)assert.equal(moduleState(true,m.service,probes),"running",m.id+" "+m.service);
});
test("half a list is no list",()=>{
 const m={id:"M02",on:true,alwaysOn:false,version:0,changedAt:null,changedBy:null,reason:null};
 assert.deepEqual(readSwitches({version:0,modules:[m],log:[]}),[{id:"M02",on:true,alwaysOn:false,version:0}]);
 for(const bad of [null,{},{modules:[]},{modules:[m,{id:"M03",on:true}]}])assert.equal(readSwitches(bad),null);
});
test("a lost answer is asked again, an old list is read again, a refusal says that nothing changed",()=>{
 assert.equal(outcome(200,""),"done");
 for(const [s,c] of [[0,"lost"],[502,""],[503,"unavailable"],[429,""]])assert.equal(outcome(s,c),"again");
 assert.equal(outcome(409,"stale_revision"),"look");assert.equal(outcome(409,"module_always_on"),"look");
 for(const [s,c] of [[403,"authority_denied"],[401,""],[422,"reason_required"],[503,"not_configured"],[503,"identity_not_configured"],[409,"idempotency_conflict"]])assert.equal(outcome(s,c),"refused");
 assert.match(refusal(409,"stale_revision","en"),/Someone else/);assert.match(refusal(403,"authority_denied","fr"),/Rien n’a été modifié/);assert.match(refusal(0,"lost","en"),/may already be done/);
});
test("the time it takes is that of the web server's list, for pages and phones",()=>{
 assert.match(read("apps/web/lib/modules-off.mjs"),/KEEP_MS=5_000/);
 assert.match(read("apps/web/app/api/mobile/v1/[...path]/route.ts"),/modulesVersion:version/);
 assert.match(takesEffect("en"),/computers and phones .* few seconds/);assert.match(takesEffect("fr"),/ordinateur et sur téléphone.*quelques secondes/);
});

// ---- the section itself, drawn in a page without a browser ----
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/"});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
const React=app("react"),{act}=React,h=React.createElement,{createRoot}=app("react-dom/client");
const css={__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
/** useLoad and the dialog frame in short; the parts and the section are the real files. */
function useLoad(loader){
 const [s,set]=React.useState({phase:"loading"}),[n,tick]=React.useState(0);
 React.useEffect(()=>{void loader(new AbortController().signal).then(r=>set(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r}));},[n]);
 return {...s,reload:React.useCallback(()=>tick(x=>x+1),[])};
}
let health;
/** What the shell knows of each module; null as on a page outside the shell. */
const AccessContext=React.createContext(null);
const help=await import("../apps/web/lib/facility-configuration/setting-help.ts");
const kit={InFrontDialog:({open,title,children})=>open?h("div",{role:"dialog","aria-label":title},children):null,Button:p=>h("a",{href:p.href},p.children),
 StateMessage:p=>h("div",{"data-kind":p.kind},p.message,p.onRetry&&h("button",{onClick:p.onRetry},"retry"))};
const classify=s=>({401:"unauthorized",403:"forbidden",409:"conflict"})[s]??"unavailable";
const dir="apps/web/components/facility-configuration/control-panel/";
function load(name){
 const module={exports:{}},out=ts.transpileModule(read(dir+name),{fileName:name,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(id=>{
  if(id.endsWith(".css"))return css;
  if(id==="./parts")return load("parts.tsx");
  if(id.endsWith("print/print-register"))return {printRegister:()=>{}};
  if(id==="../Explain")return load("../Explain.tsx");
  if(id.endsWith("/setting-help"))return help;
  if(id.endsWith("/form-help"))return {formHelp:()=>""};
  if(id.endsWith("settings-index.json"))return register;
  if(id.endsWith("dashboards/kit"))return kit;
  if(id.endsWith("catalog.json"))return JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
  if(id.endsWith("facility-settings.json"))return register;
  if(id.endsWith("workforce-routes.mjs"))return {moduleLabel};
  if(id.endsWith("module-facts"))return facts;
  if(id.endsWith("/hierarchy")||id.endsWith("facility-configuration/api"))return {csrf:()=>"form-token"};
  if(id.endsWith("reliability/client"))return {classify,call:async()=>health};
  if(id.endsWith("/uuid"))return {uuidV4:()=>crypto.randomUUID()};
  if(id.endsWith("reliability/ui"))return {useLoad};
  // What the shell knows of each module (ViewerAccess): the page reads the release gate from it. Set per test in `statuses`.
  if(id.endsWith("app-shell/viewer-access"))return {ViewerAccess:AccessContext};
  if(id==="../text")return {SECTION_OF:{M08:"clinical"}};
  return app(id);
 },module,module.exports);
 return module.exports;
}
const {Modules}=load("Modules.tsx");
/** A staff sign-in service in memory, with the rules of ModuleSwitchStore: a replay before the version check. */
function service(){
 const s={sent:[],done:new Map(),lose:0,answer:null,state:Object.fromEntries(copy.map(m=>[m.id,{on:true,version:0}]))};
 const reply=(status,body)=>({ok:status===200,status,json:async()=>body});
 globalThis.fetch=async(url,init)=>{
  if(init?.method!=="POST")return s.answer??reply(200,{version:0,log:[],modules:copy.map(m=>({id:m.id,alwaysOn:m.alwaysOn,changedAt:null,changedBy:null,reason:null,...s.state[m.id]}))});
  const id=url.split("/").at(-2),b=JSON.parse(init.body),now=s.state[id];s.sent.push({id,...b});
  if(!s.done.has(b.commandId)){
   if(now.version!==b.version)return reply(409,{error:"stale_revision"});
   now.on=b.on;now.version++;s.done.set(b.commandId,now.version);
  }
  if(s.lose-->0)throw new TypeError("network");
  return reply(200,{status:"APPLIED",id,on:b.on,version:s.done.get(b.commandId),listVersion:1});
 };
 return s;
}
const watched=[...read("deploy/synthetic/backup/server-health.yml").matchAll(/name: ([a-z0-9-]+),/g)].map(m=>({name:m[1],up:m[1]!=="nutrition-core"}));
async function open({locale="en",go=()=>{},probes={ok:true,data:{services:watched}},statuses=null}={}){
 health=probes;const box=document.createElement("div");document.body.append(box);const view=createRoot(box);
 await act(async()=>{view.render(h(AccessContext.Provider,{value:statuses},h(Modules,{locale,go})));});
 const press=el=>act(async()=>{el.click();});
 return {box,press,toggle:name=>box.querySelector(`input[aria-label="${name}"]`),dialog:()=>box.querySelector("[role=dialog]"),
  chip:name=>[...box.querySelectorAll("[role=group] button")].find(b=>b.textContent.startsWith(name)),
  async why(text){const t=box.querySelector("textarea");await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(t,text);t.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
   await press(box.querySelector("[role=dialog] button[type=submit]"));},
  done:()=>act(async()=>{view.unmount();box.remove();})};
}
test("all 41 modules are drawn, seven of them without a switch, and the settings button goes to its place",async()=>{
 service();const asked=[],p=await open({go:(...a)=>asked.push(a)});
 assert.equal(p.box.querySelectorAll("li.row").length,41);assert.equal(p.box.querySelectorAll("[role=switch]").length,34);
 await p.press(p.box.querySelector('button[aria-label$=", Medication prescribing"]'));assert.deepEqual(asked,[["clinical","M08"]]);
 await p.press(p.chip("With a problem"));assert.deepEqual([...p.box.querySelectorAll("h4")].map(x=>x.textContent),["Catering and diets"]);
 await p.done();
});
test("a module switched on but closed by the release gate is not called running: it waits for the hospital's release reference",async()=>{
 const s=service();
 // The shell marks a gated module "off" while its release reference is missing; the hospital's own switch is still on.
 let p=await open({statuses:{M14:"off",M22:"off",M08:"available"}});
 const row=name=>[...p.box.querySelectorAll("li.row")].find(li=>li.querySelector("h4").textContent===name);
 assert.match(row("Surgery and theatre").textContent,/Waiting for the hospital’s release reference/);assert.doesNotMatch(row("Surgery and theatre").querySelector(".st").textContent,/Running/);
 assert.ok(p.box.querySelector('[data-release-gate="M14"]'));assert.equal(p.box.querySelectorAll("[data-release-gate]").length,1,"Stores (M22) has no release gate: its status is not read as one");
 assert.equal(p.toggle("Surgery and theatre").checked,true,"the hospital's switch is shown as it is");assert.equal(s.sent.length,0,"nothing is sent: the page only reads");
 await p.done();
 // Switched off by the hospital: that is the switch, not the gate.
 s.state.M14={on:false,version:1};p=await open({statuses:{M14:"off"}});
 assert.equal(p.box.querySelectorAll("[data-release-gate]").length,0);await p.done();
 s.state.M14={on:true,version:2};p=await open({locale:"fr",statuses:{M14:"off"}});
 assert.match(p.box.textContent,/En attente de la référence de mise en service de l’hôpital/);await p.done();
 const page=read(dir+"Modules.tsx");
 assert.doesNotMatch(page,/AUTHORIZATION_REF|_ENABLED/,"the page reads the state the shell knows; it names no server variable and sets none");
});
test("the question says what stops, and a short reason sends nothing",async()=>{
 const s=service(),p=await open();
 await p.press(p.toggle("Allergies"));const text=p.dialog().textContent;
 for(const w of ["protects patients","What stops","Medication prescribing","Nothing is deleted","few seconds"])assert.ok(text.includes(w),w);
 await p.why("no");assert.equal(s.sent.length,0);assert.ok(p.dialog());await p.done();
});
test("after a lost answer the same command is sent again, and the switch is made once",async()=>{
 const s=service(),p=await open();s.lose=1;
 await p.press(p.toggle("Stores"));await p.why("stock count");assert.match(p.dialog().textContent,/may already be done/);
 await p.why("stock count today");
 assert.equal(s.sent.length,2);assert.equal(s.sent[0].commandId,s.sent[1].commandId);assert.equal(s.state.M22.version,1);
 assert.equal(p.dialog(),null);assert.match(p.box.querySelector("[aria-live]").textContent,/Stores is switched off\..*few seconds/);assert.equal(p.toggle("Stores").checked,false);
 await p.done();
});
test("when somebody else switched it, that is said and the list is read again",async()=>{
 const s=service(),p=await open();s.state.M25={on:false,version:1};
 await p.press(p.toggle("Transport and ambulances"));await p.why("no vehicle");
 assert.equal(p.dialog(),null);assert.match(p.box.querySelector("[aria-live]").textContent,/Someone else/);assert.equal(p.toggle("Transport and ambulances").checked,false);
 await p.done();
});
test("a module is not switched on before the one it needs",async()=>{
 const s=service();s.state.M19={on:false,version:1};s.state.M20={on:false,version:1};const p=await open();
 await p.press(p.toggle("Insurance and claims"));await p.why("back again");
 assert.equal(s.sent.length,0);assert.match(p.dialog().textContent,/Switch these on first: Billing and cashier/);await p.done();
});
test("an unread server watch and a refused list each say so",async()=>{
 const s=service();let p=await open({probes:{ok:false,kind:"unavailable"}});
 assert.match(p.box.textContent,/could not be read, so problems are not shown/);assert.doesNotMatch(p.box.textContent,/Running/);await p.done();
 s.answer={ok:false,status:403,json:async()=>({error:"authority_denied"})};p=await open({locale:"fr"});
 assert.ok(p.box.querySelector("[data-kind=denied]"));assert.equal(p.box.querySelectorAll("li.row").length,0);await p.done();
});
