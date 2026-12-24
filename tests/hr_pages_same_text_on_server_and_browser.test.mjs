// 24 December 2026: the browser runs of the HR pages reported React error 418: the words the server wrote were not the words of the browser's first
// drawing. The page stood in a Suspense boundary, which React takes over after the frame around it. By then the frame knew the person's rights, so
// "HR officer" had become "HR manager" and the whole page was thrown away and drawn again. Here the real page is written by the server and taken over
// by React in a document, with the rights known at once.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),web=path.join(root,"apps/web"),app=createRequire(path.join(web,"package.json"));
const React=app("react"),ts=app("typescript"),{JSDOM}=createRequire(path.join(root,"package.json"))("jsdom");

/** The modules of one side. The server and the browser each keep their own, as in the hospital. */
function side(){
 const cache=new Map(),router={push(){},replace(){},refresh(){},prefetch(){}};
 return function load(file){
  if(cache.has(file))return cache.get(file).exports;
  const module={exports:{}},text=readFileSync(file,"utf8");cache.set(file,module);
  if(file.endsWith(".json"))return module.exports=JSON.parse(text);
  const code=ts.transpileModule(text,{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function("require","module","exports",code)(name=>{
   if(name==="next/link")return {__esModule:true,default:({children,prefetch,...p})=>React.createElement("a",p,children)};
   if(name==="next/navigation")return {useRouter:()=>router,useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/hr/work"};
   if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
   // The rights service answers as early as it can: right after the frame is taken over.
   if(name.endsWith("ui/ActionButton"))return {useCapabilities(){const [known,setKnown]=React.useState(false);React.useLayoutEffect(()=>{const id=setTimeout(()=>setKnown(true));return()=>clearTimeout(id);},[]);
    return React.useMemo(()=>({phase:known?"known":"loading",can:()=>known?true:null}),[known]);}};
   if(!name.startsWith("."))return app(name);
   const at=path.resolve(path.dirname(file),name);
   return load([at,...[".ts",".tsx",".mjs","/index.ts","/index.tsx"].map(x=>at+x)].find(x=>path.extname(x)&&existsSync(x)));
  },module,module.exports);
  return module.exports;
 };
}
function page(load,lang){
 const at=f=>load(path.join(web,f)),{NEUTRAL_PROFILE}=at("lib/facility-configuration/facility-settings.ts");
 const profile={...NEUTRAL_PROFILE,configured:true,timeZone:"Africa/Douala"},h=React.createElement;
 return h(at("lib/app-shell/lang-sync.ts").InitialShellLanguage.Provider,{value:lang},h(at("components/app-shell/FacilitySeedProvider.tsx").FacilitySeedProvider,{identity:null,profile,branding:null},
  h(at("components/hr/people/Screen.tsx").PeopleScreen,{screen:{kind:"home"},profile:"R31"})));
}
const RealDate=Date;
/** Server on UTC, the person's computer on another clock, both at the same moment. Gives what each side wrote and what React reported. */
async function takeOver(moment,lang){
 const now=RealDate.parse(moment),zone=process.env.TZ,kept=new Map();
 const put=(k,value)=>{kept.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});};
 put("Date",class extends RealDate{constructor(...a){if(a.length)super(...a);else super(now);}static now(){return now;}});
 const error=console.error;console.error=()=>{};
 try{
  process.env.TZ="UTC";
  const html=app("react-dom/server").renderToString(page(side(),lang));
  process.env.TZ="Pacific/Auckland";
  const {window}=new JSDOM(`<!doctype html><html lang="${lang}"><body><div id="page">${html}</div></body></html>`,{url:"https://web-synthetic.test/workforce/hr/work",pretendToBeVisual:true});
  window.document.cookie="synq_lang="+lang;
  // The lists never answer here: only the first drawing is looked at.
  const fetch=()=>new Promise(()=>{});
  for(const [k,v] of Object.entries({window,document:window.document,navigator:window.navigator,sessionStorage:window.sessionStorage,localStorage:window.localStorage,Element:window.Element,HTMLElement:window.HTMLElement,HTMLIFrameElement:window.HTMLIFrameElement,Node:window.Node,Event:window.Event,CustomEvent:window.CustomEvent,fetch}))put(k,v);
  const reported=[],box=window.document.getElementById("page"),say=e=>reported.push(e.message);
  const tree=app("react-dom/client").hydrateRoot(box,page(side(),lang),{onRecoverableError:say,onUncaughtError:say,onCaughtError:say});
  await new Promise(done=>setTimeout(done,150));
  // On a busy machine the correction comes later than that.
  for(let i=0;i<100&&lang==="en"&&!box.textContent.includes("HR manager");i++)await new Promise(done=>setTimeout(done,50));
  const after=box.textContent;tree.unmount();await new Promise(done=>setTimeout(done,20));window.close();
  return {html,after,reported};
 }finally{
  console.error=error;if(zone===undefined)delete process.env.TZ;else process.env.TZ=zone;
  for(const [k,d] of kept)if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];
 }
}
for(const lang of ["en","fr"])test("My work of HR is taken over as the server wrote it, and the job is corrected afterwards: "+lang,async()=>{
 const {html,after,reported}=await takeOver("2026-12-24T03:01:00Z",lang);
 assert.match(html,lang==="fr"?/Mon travail/:/HR officer/);
 assert.deepEqual(reported,[]);
 if(lang==="en")assert.match(after,/HR manager/);
});
test("half past midnight in Douala: the server already writes the hospital's day, not its own",async()=>{
 const {html,after,reported}=await takeOver("2026-12-24T23:30:00Z","en");
 assert.match(html,/Friday,? 25 December 2026/);assert.match(after,/Friday,? 25 December 2026/);
 assert.deepEqual(reported,[]);
});
test("no drawn page stands in a boundary inside a frame that learns the rights later; a day drawn with the page uses the profile's zone",()=>{
 const read=f=>readFileSync(path.join(web,f),"utf8");
 assert.doesNotMatch(read("components/hr/people/Screen.tsx"),/<Suspense/);
 for(const f of ["components/hr/people/Home.tsx","components/hr/pay/Home.tsx"])assert.match(read(f),/facilityToday\(zone\)/,f);
 assert.match(read("components/support-clinics/register/Workspace.tsx"),/showDate\(new Date\(\),lang,fp\.timeZone\?\?null\)/);
});
