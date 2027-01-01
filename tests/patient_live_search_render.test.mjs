// Owner's order O1, on the page itself: the shared patient picker lists the patients under the box while the name is typed.
// The page loader is the one of late_answer_other_patient.test.mjs.
import test,{afterEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce"});
for(const k of ["window","document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLDialogElement"])globalThis[k]=dom.window[k]??dom.window;
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.Element.prototype.scrollTo=function(){};
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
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
const id=(kind,n)=>`${String(n).repeat(8)}-0000-4000-8000-00000000000${kind}`;
const A={patient:id(1,1),stay:id(2,1)},B={patient:id(1,2),stay:id(2,2)};
/** The service: `held` answers wait until they are let go, so the order of the answers is chosen by the test. */
let answer=()=>null;const held=[];
globalThis.fetch=async(url,init)=>{
 const r=answer(String(url),init);const reply=()=>new Response(JSON.stringify(r?.body??{error:"not_found"}),{status:r?.status??(r?200:404),headers:{"content-type":"application/json"}});
 if(r?.hold)return new Promise(done=>held.push(()=>done(reply())));
 return reply();
};
const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,20));});
const letGo=async()=>{await act(async()=>{held.splice(0).forEach(f=>f());});await settle();};
/** Every page is closed after its test, also after a failed one: an open page keeps its timers running. */
const openPages=new Set();
afterEach(async()=>{for(const p of [...openPages])await p.close();});
async function mount(node){
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>page.render(node));await settle();
 const it={host,show:async n=>{await act(async()=>page.render(n));await settle();},close:async()=>{if(!openPages.delete(it))return;await act(async()=>page.unmount());host.remove();}};
 openPages.add(it);return it;
}
const press=async el=>{assert.ok(el,"the button is there");await act(async()=>el.click());await settle();};

const names={[A.patient]:{legalName:"AMA FIRST",dateOfBirth:"1990-01-01",administrativeSex:"female"},[B.patient]:{legalName:"AMADOU SECOND",dateOfBirth:"1984-06-15",administrativeSex:"male"}};
/** The registry: the facility list, the names read together, and the search, whose answers the test can hold back. */
const searches=[];
const registry=found=>(url,init)=>{
 if(url.includes("/names?ids="))return {body:{items:url.split("ids=")[1].split(",").filter(p=>names[p]).map(p=>({patientId:p,...names[p]}))}};
 if(url.includes("read/")){const p=url.split("read/")[1];return names[p]?{body:{patientId:p,...names[p]}}:null;}
 if(url.includes("/page"))return {body:{items:[]}};
 if(url.endsWith("/search")){const asked=JSON.parse(init.body);searches.push(asked);return found(asked);}
 return null;
};
const type=async(box,words)=>{
 await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(box,words);box.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
};
const key=async(box,k)=>{await act(async()=>{box.dispatchEvent(new dom.window.KeyboardEvent("keydown",{key:k,bubbles:true,cancelable:true}));});};
const pause=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
const picker=(props={})=>{const pickers=load("apps/web/components/shared-pickers/pickers.tsx"),{ViewerAccess}=load("apps/web/lib/app-shell/viewer-access.ts");
 return h(ViewerAccess.Provider,{value:{"read.patientSearch":props.right??"available"}},h(pickers.PatientPicker,{id:"pick",value:"",onChange(){},lang:"en",...props}));};

test("typing a name lists the patients under the box without a button; Down and Enter choose; Escape closes",async()=>{
 searches.length=0;answer=registry(()=>({body:{items:[{patientId:A.patient,identityStatus:"ACTIVE"},{patientId:B.patient,identityStatus:"ACTIVE"}]}}));
 const chosen=[],p=await mount(picker({onChange:v=>chosen.push(v)})),box=p.host.querySelector("#pick-name"),list=p.host.querySelector("#pick-found");
 assert.equal(box.getAttribute("role"),"combobox");assert.equal(box.getAttribute("aria-controls"),"pick-found");assert.equal(list.getAttribute("role"),"listbox");
 assert.equal(p.host.querySelector('label[for="pick-name"]').textContent,"Patient name");
 await type(box,"a");await pause(320);assert.equal(searches.length,0,"one letter is not searched");assert.equal(list.hidden,true);
 await type(box,"am");assert.match(p.host.querySelector("#pick-status").textContent,/Searching/);assert.equal(searches.length,0,"nothing goes out during the pause");
 await type(box,"ama");await pause(320);
 assert.deepEqual(searches,[{legalName:"ama"}],"one search for the last words");
 const entries=[...list.querySelectorAll('[role="option"]')];
 assert.equal(list.hidden,false);assert.equal(box.getAttribute("aria-expanded"),"true");assert.equal(entries.length,2);
 assert.match(entries[0].textContent,/AMA FIRST/);assert.match(entries[0].textContent,/Female/);assert.match(entries[1].textContent,/AMADOU SECOND/);assert.match(entries[1].textContent,/Male/);
 assert.match(p.host.querySelector("#pick-status").textContent,/2 patients in the list/);
 await key(box,"ArrowDown");assert.equal(box.getAttribute("aria-activedescendant"),"pick-hit-"+A.patient);
 await key(box,"ArrowDown");assert.equal(box.getAttribute("aria-activedescendant"),"pick-hit-"+B.patient);
 await key(box,"Escape");assert.equal(list.hidden,true);assert.deepEqual(chosen,[]);
 await key(box,"ArrowDown");await key(box,"ArrowDown");await key(box,"Enter");
 assert.deepEqual(chosen,[A.patient]);assert.equal(list.hidden,true);
 // The list field under it, which the browser tests use, holds the same patients.
 assert.ok(p.host.querySelector('select#pick option[value="'+B.patient+'"]'));
 await p.close();
});
test("a late answer to earlier words is never listed under the newer words; nobody found is said in English and French",async()=>{
 searches.length=0;
 answer=registry(asked=>asked.legalName==="ama"?{hold:true,body:{items:[{patientId:A.patient,identityStatus:"ACTIVE"}]}}:asked.legalName==="amadou"?{body:{items:[{patientId:B.patient,identityStatus:"ACTIVE"}]}}:{body:{items:[]}});
 const p=await mount(picker()),box=p.host.querySelector("#pick-name"),list=p.host.querySelector("#pick-found");
 await type(box,"ama");await pause(320);await type(box,"amadou");await pause(320);
 assert.deepEqual([...list.querySelectorAll('[role="option"]')].map(e=>e.getAttribute("data-patient-id")),[B.patient]);
 await letGo();
 assert.deepEqual([...list.querySelectorAll('[role="option"]')].map(e=>e.getAttribute("data-patient-id")),[B.patient],"the answer for 'ama' came late and is dropped");
 await type(box,"zzz");await pause(320);
 assert.equal(list.hidden,true);assert.match(p.host.querySelector("#pick-status").textContent,/No patient matched/);
 await p.close();
 const fr=await mount(picker({lang:"fr"})),b2=fr.host.querySelector("#pick-name");
 await type(b2,"zzz");assert.match(fr.host.querySelector("#pick-status").textContent,/Recherche en cours/);await pause(320);
 assert.match(fr.host.querySelector("#pick-status").textContent,/Aucun patient trouvé/);
 await fr.close();
});
test("the Search button still works and is not needed; a job that may not search asks nothing while typing",async()=>{
 searches.length=0;answer=registry(()=>({body:{items:[{patientId:A.patient,identityStatus:"ACTIVE"}]}}));
 const p=await mount(picker()),box=p.host.querySelector("#pick-name");
 await type(box,"ama");await press([...p.host.querySelectorAll('[data-patient-picker="pick"] button')].find(b=>b.textContent==="Search"));
 assert.equal(searches.length,1,"the button searches at once, in place of the search that was waiting");
 await pause(320);assert.equal(searches.length,1);
 assert.ok(p.host.querySelector('select#pick option[value="'+A.patient+'"]'));
 await p.close();
 const no=await mount(picker({right:"role"})),b2=no.host.querySelector("#pick-name");
 await type(b2,"ama");await pause(320);
 assert.equal(searches.length,1);assert.match(no.host.textContent,/Your role cannot search patients by name/);
 await no.close();
});
