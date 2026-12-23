/* Browser fixture for the drawn pharmacist (R11) and laboratory (R15) pages: the real React components in Chrome, bundled from the
 * repository, with explicitly synthetic same-origin API answers. Not a live clinical integration and not an acceptance claim.
 * Only framework navigation (next/link, next/navigation) is substituted; module CSS is injected as written, globals.css as a stylesheet. */
import {createRequire} from "node:module";
import {mkdtemp,readdir,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {trackedStylesheets} from "./tracked_stylesheets.mjs";

const require=createRequire(import.meta.url);
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
export const web=file=>path.join(root,"apps/web",file);
export const ORIGIN="https://fixture.invalid";
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
export {defer};

/**
 * Does one thing with a control. When the browser cannot do it the script stops as before, and the message also says where the control stands, what
 * lies over it, and the layout of each element around it, so that a hidden or covered control can be found from the log of the run alone.
 */
export async function actOn(locator,action){
 try{return await action(locator);}
 catch(error){
  const place=await locator.first().evaluate(control=>{
   const name=e=>e.tagName+(e.id?"#"+e.id:"")+(e.getAttribute("class")?"."+e.getAttribute("class").split(/\s+/).join("."):""),box=control.getBoundingClientRect(),around=[];
   for(let e=control;e;e=e.parentElement){const s=getComputedStyle(e),r=e.getBoundingClientRect();around.push([name(e),s.display,s.visibility,s.position,s.zIndex,s.pointerEvents,s.overflow,e.inert?"inert":"",[r.x,r.y,r.width,r.height].map(Math.round).join(",")].join(" "));}
   return {window:[innerWidth,innerHeight,scrollX,scrollY],over:document.elementsFromPoint(box.x+box.width/2,box.y+box.height/2).slice(0,6).map(name),around};
  },null,{timeout:2000}).catch(()=>null);
  throw Error(error.message.split("\n")[0]+" "+JSON.stringify(place),{cause:error});
 }
}

/**
 * entry: the source of entry.tsx (it may import with web(...) paths, JSON-quoted). api: async ({method,path,query,body,key})=>[status,json]|undefined;
 * undefined answers 404 {error:"fixture_missing"}. watch: [{file,from,to}] adds a listening point to a component's source while it is bundled (the
 * file on disk is untouched); a text that is no longer there stops the fixture instead of silently listening to nothing. Returns the page, the recorded API calls and a close().
 */
export async function drawnFixture({name,entry,api,viewport={width:1440,height:1000},watch=[]}){
 const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpackModule=require("next/dist/compiled/webpack/webpack"),webpack=webpackModule.webpack;
 const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[web("")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[web("")]}));
 const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-"+name+"-"));
 let browser;
 try{
  const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entryFile=path.join(temporary,"entry.tsx");
  await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});const watch=${JSON.stringify(watch)};module.exports=function(source){for(const point of watch)if(this.resourcePath.endsWith(point.file)){if(!source.includes(point.from))throw Error("watched text not found in "+point.file+": "+point.from);source=source.replace(point.from,point.to);}return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
  // The application gives every module file class names of its own. Here a name stays as written, so that a script can read it, unless globals.css or
  // another module file uses it too (.stack, .panel, .page): then it ends in a mark of its file. Without that, the rule of one file would lay out the
  // elements of another (a 12px bar over a whole form), which never happens in the application. :global(x) becomes x.
  const namesOf=text=>new Set([...text.replace(/\/\*[\s\S]*?\*\//g,"").replace(/:global\([^)]*\)/g,"").matchAll(/\.([A-Za-z_][\w-]*)(?=[^{}]*\{)/g)].map(m=>m[1]));
  const taken=namesOf(await readFile(web("app/globals.css"),"utf8")),once=new Set();
  for(const folder of ["app","components"])for(const file of await readdir(web(folder),{recursive:true}))if(file.endsWith(".module.css"))
   for(const name of namesOf(await readFile(path.join(web(folder),file),"utf8")))(once.has(name)?taken:once).add(name);
  await writeFile(css,`const taken=new Set(${JSON.stringify([...taken])});module.exports=function(source){const own=this.resourcePath.endsWith(".module.css"),mark="_"+require("node:crypto").createHash("sha256").update(this.resourcePath).digest("hex").slice(0,6);const text=source.split(/(:global\\([^)]*\\))/).map(part=>part.startsWith(":global(")?part.slice(8,-1):own?part.replace(/\\.([A-Za-z_][\\w-]*)/g,(all,name)=>taken.has(name)?all+mark:all):part).join("");return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);const taken=new Set("+JSON.stringify(own?[...taken]:[])+");export default new Proxy({}, {get:(_,key)=>taken.has(key)?key+"+JSON.stringify(mark)+":String(key)});";};`);
  // A link records where it would go (window.__followed) and stays on the page; onClick handlers (hand-overs) still run. A script that wants
  // the address to change defines window.__go(href) (shellEntry below does): it gets the ordinary presses only.
  await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,href,...props},ref){return React.createElement("a",{...props,href,ref,onClick:event=>{onClick?.(event);const plain=!event.defaultPrevented&&!event.button&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&!event.currentTarget.target&&!event.currentTarget.hasAttribute("download");event.preventDefault();(window.__followed??=[]).push(String(href));if(plain)window.__go?.(String(href));}},children);});`);
  await writeFile(navigation,"exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);exports.useRouter=()=>({push(h){(window.__followed??=[]).push(String(h));window.__go?.(String(h));},replace(h){(window.__followed??=[]).push(String(h));},refresh(){},back(){},prefetch(){}});exports.redirect=h=>{throw Error('redirect '+h);};exports.notFound=()=>{throw Error('not found');};");
  await writeFile(entryFile,entry);
  await new Promise((resolve,reject)=>webpack({mode:"development",entry:entryFile,output:{path:temporary,filename:"bundle.js"},
   module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
   resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},
   plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],
   optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
  const bundle=await readFile(path.join(temporary,"bundle.js"));
  const globals=await readFile(web("app/globals.css"));
  browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
  const context=await browser.newContext({viewport});const page=await context.newPage();page.setDefaultTimeout(8000);
  const errors=[],calls=[];page.on("pageerror",error=>errors.push(error.message));page.on("dialog",dialog=>dialog.dismiss());
  const stylesheets=await trackedStylesheets(root,page);
  const json=(route,status,value)=>route.fulfill({status,contentType:"application/json",headers:{"cache-control":"no-store"},body:JSON.stringify(value)});
  await page.route(ORIGIN+"/**",async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname==="/"||/^\/(?:workforce|platform)(?:\/|$)/.test(url.pathname)){await route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Synthetic drawn fixture</title><link rel="stylesheet" href="/apps/web/app/globals.css"></head><body style="margin:0"><script>window.process={env:{}}</script><div id="root"></div><script src="/bundle.js"></script></body></html>'});return;}
   if(url.pathname==="/bundle.js"){await route.fulfill({contentType:"application/javascript",body:bundle});return;}
   if(url.pathname==="/apps/web/app/globals.css"){await route.fulfill({contentType:"text/css",body:globals});return;}
   if(await stylesheets.serve(route,url))return;
   if(!url.pathname.startsWith("/api/")){await route.fulfill({status:404,contentType:"text/plain",body:"fixture_missing"});return;}
   let body=null;try{body=request.method()==="POST"?request.postDataJSON():null;}catch{body=null;}
   const call={method:request.method(),path:url.pathname,query:url.search,body,key:request.headers()["idempotency-key"]??null};calls.push(call);
   const answer=await api(call);
   if(!answer){await json(route,404,{error:"fixture_missing"});return;}
   await json(route,answer[0],answer[1]);
  });
  await page.goto(ORIGIN+"/");
  return {page,context,errors,calls,stylesheets,
   posts:prefix=>calls.filter(c=>c.method==="POST"&&c.path.startsWith(prefix)),
   async close(){await browser?.close();await rm(temporary,{recursive:true,force:true});}};
 }catch(error){await browser?.close();await rm(temporary,{recursive:true,force:true});throw error;}
}

/**
 * entry.tsx of a script about the page frame: the real AppShell around `body` (JSX that may use `scenario`, `state` and `at`, the open path), in StrictMode unless strict is false.
 * window.__scenario({route,language,state,shell}) opens a page; links and the router then change the address like the application does.
 * window.__hold keeps a followed link in window.__queued until window.__commit(href); window.__veto refuses every link as a page's own guard may.
 */
export const shellEntry=({imports="",body,strict=true})=>`import React,{useEffect,useState} from "react";import {createRoot} from "react-dom/client";
import {AppShell} from ${JSON.stringify(web("components/app-shell/AppShell.tsx"))};import {setShellLang} from ${JSON.stringify(web("lib/app-shell/lang-sync.ts"))};
${imports}
// The readable form token of a signed-in session: without it the frame says that the sign-in has ended.
document.cookie="__Host-synq_ops_csrf=synthetic-session;Secure;Path=/";
window.__intents=[];window.addEventListener("medicuria:navigation-intent",event=>window.__intents.push(event.detail));
document.addEventListener("click",event=>{if(window.__veto&&event.target.closest?.("a"))event.preventDefault();},true);
function Fixture(){
 const [scenario,setScenario]=useState(null),[serial,setSerial]=useState(0),[,setRoute]=useState("");
 window.__commit=href=>{history.pushState({},"",href);setRoute(href);window.dispatchEvent(new Event("medicuria:navigation-change"));};
 window.__go=href=>{if(window.__hold)window.__queued=href;else window.__commit(href);};
 window.__scenario=value=>{window.dispatchEvent(new PopStateEvent("popstate"));setShellLang(value.language);history.replaceState({},"",value.route);setRoute(value.route);setScenario(value);setSerial(n=>n+1);};
 useEffect(()=>{const back=()=>setRoute(location.pathname+location.search+location.hash);window.addEventListener("popstate",back);return()=>window.removeEventListener("popstate",back);},[]);
 if(!scenario)return <p>Fixture</p>;
 const at=location.pathname,state={identityReady:true,signedIn:true,user:"Synthetic staff",facility:"Synthetic facility",...scenario.state};
 return <AppShell key={serial} shell={scenario.shell??"workforce"} state={state}>${body}</AppShell>;
}
createRoot(document.getElementById("root")).render(${strict?"<React.StrictMode><Fixture/></React.StrictMode>":"<Fixture/>"});`;

/** No horizontal page scroll, and every control of the open side panel is at least min px tall and inside the viewport. */
export async function fitsPhone(page,dialog,min=48){
 return page.evaluate(({selector,min})=>{
  const box=document.querySelector(selector);const width=innerWidth;
  const controls=box?[...box.querySelectorAll("button:not(:disabled),select:not(:disabled),input:not([type=checkbox]):not([type=radio]):not(:disabled)")].filter(el=>el.getClientRects().length):[];
  return {page:document.documentElement.scrollWidth<=width+1,panel:!!box&&box.getBoundingClientRect().width<=width+1,
   small:controls.filter(el=>el.getBoundingClientRect().height<min-0.5).map(el=>(el.getAttribute("aria-label")||el.textContent||el.id||el.tagName).trim().slice(0,40))};
 },{selector:dialog,min});
}
