// The shared ConfirmDialog is drawn on the page itself (a portal). A page sent ready-made by the server must be taken over by React without a
// mismatch (React error 418, seen on six clinical screens on 25 December 2026): the dialog waits for that first draw and then works as before.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const React=app("react"),{act}=React,h=React.createElement,{renderToString}=app("react-dom/server");
const file=path.join(root,"apps/web/components/dashboards/kit/Controls.tsx"),module={exports:{}};
const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
new Function("require","module","exports",out)(name=>{
 if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
 if(name==="./in-front-context")return {InFrontContext:React.createContext({})};
 if(name.endsWith("allergy-reading.mjs"))return {allergyGapWords:()=>""};
 return app(name);
},module,module.exports);
const {ConfirmDialog}=module.exports;
const page=open=>h("section",null,h("h1",null,"Triage"),h(ConfirmDialog,{open,title:"Leave?",message:"Not saved",onConfirm(){},onCancel(){}}),h("p",null,"After"));
// Drawn while there is no browser at all, as the server does.
const html={closed:renderToString(page(false)),open:renderToString(page(true))};
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/"});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
let shown=0;   // jsdom has no modal dialogs
dom.window.HTMLDialogElement.prototype.showModal=function(){shown++;this.setAttribute("open","");};
dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open");};
const {createRoot,hydrateRoot}=app("react-dom/client");

for(const open of [false,true])test(`a ready-made page with ${open?"an open":"a closed"} question is taken over without a mismatch`,async()=>{
 shown=0;const box=document.createElement("div");box.innerHTML=html[open?"open":"closed"];document.body.append(box);
 const heading=box.querySelector("h1"),errors=[];let view;
 await act(async()=>{view=hydrateRoot(box,page(open),{onRecoverableError:e=>errors.push(String(e.message))});});
 assert.deepEqual(errors,[]);
 assert.equal(box.querySelector("h1"),heading,"the server's page is kept, not drawn a second time");
 const dialog=document.querySelector("body>dialog");
 assert.ok(dialog,"the question stands on the page itself");
 assert.equal(shown,open?1:0);
 if(!open){await act(async()=>view.render(page(true)));assert.equal(shown,1);}
 assert.equal(document.activeElement.className,"dialogCancel","the safe answer has the focus");
 await act(async()=>view.unmount());box.remove();
});
test("a question that appears later in an open page is there at once",async()=>{
 shown=0;const box=document.createElement("div");document.body.append(box);const view=createRoot(box);
 await act(async()=>view.render(page(true)));
 assert.equal(shown,1);
 await act(async()=>view.unmount());box.remove();
});
