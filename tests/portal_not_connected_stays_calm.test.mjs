// Patient portal: where no service supplies the bills, the calm sentence stays; the 30 s refresh neither asks again nor flashes "Loading".
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/"});
for(const k of ["document","HTMLElement","Element","Node","Event"])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const cache=new Map();
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(name=>{
  if(name.endsWith("/portal-kit"))return {Ico:()=>null,Empty:p=>h("p",null,p.children),Btn:p=>h("button",{onClick:p.onClick},p.label)};
  if(!name.startsWith("."))return app(name);
  const base=path.resolve(path.dirname(file),name),ext=["",".ts",".tsx"].find(e=>/\.[a-z]+$/.test(base+e)&&existsSync(base+e));
  return base.endsWith(".mjs")?createRequire(file)(base):load(base+ext);
 },module,module.exports);
 return module.exports;
}
const {useLoad,StateView}=load(path.join(root,"apps/web/components/patient-portal/portal-core.tsx"));
const {pdict}=load(path.join(root,"apps/web/lib/patient-portal/patient-i18n.ts"));

async function open(lang,code){
 let asked=0,bills;const seen=[];
 globalThis.fetch=async()=>{asked++;return {ok:false,status:503,json:async()=>({error:code})};};
 function Bills(){bills=useLoad("bills","");seen.push(bills.phase);return h(StateView,{phase:bills.phase,code:bills.code,t:pdict[lang],onRetry(){}});}
 const host=document.getElementById("root"),page=createRoot(host);
 await act(async()=>{page.render(h(Bills));});
 return {host,seen,asked:()=>asked,again:quiet=>act(async()=>{await bills.reload(quiet);}),close:()=>act(async()=>page.unmount())};
}
for(const lang of ["en","fr"])test("Bills not connected ("+lang+"): the sentence stays, the refresh asks nothing",async()=>{
 const p=await open(lang,"billing_unavailable");
 assert.equal(p.host.textContent,pdict[lang].billsNotHere);
 const before=p.seen.length;
 await p.again(true);await p.again(true);
 assert.equal(p.asked(),1);assert.equal(p.seen.slice(before).includes("loading"),false);assert.equal(p.host.textContent,pdict[lang].billsNotHere);
 await p.again(false);assert.equal(p.asked(),2,"opened again by the person, it is asked again");
 await p.close();
});
test("A short failure is still asked again by the refresh",async()=>{
 const p=await open("en","portal_unavailable");
 await p.again(true);assert.equal(p.asked(),2);
 await p.close();
});
