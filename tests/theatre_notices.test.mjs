// Theatre notifications (13-theatre.html noticesPage): the drawn list, Open to the shared page, and "Mark all read" that only reads: an urgent
// message is never acknowledged by it. Plus the one main heading of the gate and patient homes.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce"});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.Event=dom.window.Event;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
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
const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,30));});
test("the drawn list: When, Message, Priority, Open; reading all acknowledges nothing",async()=>{
 const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",sent=[];
 globalThis.fetch=async(url,init)=>{
  if(init?.method==="POST")sent.push([String(url),init.body]);
  const body=String(url).endsWith("/M37/inbox")?{items:[{item_id:A,title:"Set recalled",severity:"CRITICAL",created_at:"2026-12-23T08:00:00Z"},{item_id:B,title:"List changed",severity:"LOW",read_at:"2026-12-23T09:00:00Z"}]}:String(url).endsWith("/inbox/read")?{read:[A]}:{};
  return new Response(JSON.stringify(body),{status:200,headers:{"content-type":"application/json"}});
 };
 load("apps/web/lib/app-shell/viewer-access.ts");
 const {TheatreNotices}=load("apps/web/components/surgery-and-theatre/TheatreNotices.tsx");
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>page.render(h(TheatreNotices)));await settle();
 assert.deepEqual([...host.querySelectorAll("thead th")].map(x=>x.textContent.trim()),["When","Message","Priority",""]);
 assert.equal(host.querySelectorAll("h1").length,1);
 const rows=[...host.querySelectorAll("tbody tr")];assert.equal(rows.length,2);
 assert.match(rows[0].textContent,/Set recalled.*Urgent/);assert.match(rows[1].textContent,/List changed.*Read/,"a message that was opened is read");
 assert.ok(rows[0].querySelector("a").getAttribute("href").endsWith("?item="+A),"Open leads to its page, where the note for a critical message is");
 await act(async()=>{[...host.querySelectorAll("button")].find(b=>/Mark all read/.test(b.textContent)).click();});await settle();
 assert.equal(sent.length,1);assert.match(sent[0][0],/\/inbox\/read$/);assert.deepEqual(JSON.parse(sent[0][1]),{itemIds:[A]});
 assert.ok(!sent.some(([url])=>/acknowledge/.test(url)));
 await act(async()=>page.unmount());host.remove();
});
test("the gate and patient homes name the page in one main heading, not a person",()=>{
 const read=p=>readFileSync(path.join(root,"apps/web/components",p),"utf8");
 assert.match(read("gate/GateHome.tsx"),/<h1 id="my-work" className="visually-hidden">/);assert.doesNotMatch(read("gate/GateHome.tsx"),/role="heading"/);
 assert.match(read("patient-portal/PatientPortal.tsx"),/<h1 className="visually-hidden">\{screenName\("S01",c\.lang\)\}<\/h1>/);
});
