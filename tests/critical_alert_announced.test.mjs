// Accessibility point A11Y-07 (22 December 2026): a critical alert that appears on a page already open was only a red banner; a screen reader said
// nothing. The one critical alert of the platform now says its own words, at once, one time.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/"});
for(const k of ["window","document","HTMLElement","Element","Node","Event"])globalThis[k]=dom.window[k]??dom.window;
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const file=path.join(root,"apps/web/components/dashboards/kit/Kit.tsx"),module={exports:{}};
const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
new Function("require","module","exports",out)(name=>{
 if(name==="next/link")return {__esModule:true,default:({children,...p})=>h("a",p,children)};
 if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
 return app(name);
},module,module.exports);
const {CriticalAlerts,CriticalAlert}=module.exports;
const wait=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
const spoken=()=>[...document.querySelectorAll("[data-critical-live]")].map(x=>x.textContent).join("|");
async function open(host=document.body){
 const box=document.createElement("div");host.append(box);const page=createRoot(box);
 return {show:node=>act(async()=>page.render(node)),close:async()=>{await act(async()=>page.unmount());box.remove();document.querySelectorAll("[data-critical-live]").forEach(x=>x.remove());}};
}
const list=(title,detail,id="k")=>h(CriticalAlerts,{label:"Urgent alerts"},h(CriticalAlert,{id,title,detail,href:"/x",actionLabel:"Open"}));

test("an alert that appears on an open page is said at once, with its title and detail and without the button's words",async()=>{
 const p=await open();
 await p.show(h("p",null,"Quiet"));await wait(200);assert.equal(spoken(),"");
 await p.show(list("Critical potassium","Synthetic Patient A","a"));await wait(200);
 const live=document.querySelector("[data-critical-live]");
 assert.equal(live.getAttribute("aria-live"),"assertive");assert.ok(live.classList.contains("visually-hidden"));
 assert.equal(live.textContent,"Critical potassium. Synthetic Patient A");
 assert.ok(document.querySelector("ul[data-critical-alerts]>li"),"the banners stay a list");
 await p.close();
});
test("a refresh of the page does not say it again; a changed count does",async()=>{
 const p=await open();
 await p.show(list("2 critical results","since 5 min","b"));await wait(200);
 await p.show(list("2 critical results","since 6 min","b"));await wait(200);
 assert.equal(spoken(),"2 critical results. since 5 min");
 await p.show(h("p",null,"Loading"));await p.show(list("2 critical results","since 5 min","b"));await wait(200);
 assert.equal(spoken(),"2 critical results. since 5 min");
 await p.show(list("3 critical results","since 5 min","b"));await wait(200);
 assert.match(spoken(),/3 critical results/);
 await p.close();
});
test("an alert inside an open dialog is said inside that dialog, and one already in an alert region is not said twice",async()=>{
 const dialog=document.createElement("dialog");document.body.append(dialog);
 const p=await open(dialog);await p.show(list("Stop","Wrong patient","c"));await wait(200);
 assert.equal(dialog.querySelector(":scope>[data-critical-live]").textContent,"Stop. Wrong patient");
 await p.close();dialog.remove();
 const q=await open();await q.show(h("div",{role:"alert"},list("Problem","Not saved","d")));await wait(200);
 assert.equal(spoken(),"");await q.close();
});
