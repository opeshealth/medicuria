/* Real React, CSS and Chrome with synthetic same-origin replies. No live clinical data or acceptance claim.
 * 1. An unavailable, a denied and an empty list are three different states (M13-S06).
 * 2. Language and sign-out have one owner inside the shared shell (M21-S02), and stay on a page without the shell.
 * 3. Panel headings meet the v2.2 16px minimum, and the installed text-size scanner measures headings. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {trackedStylesheets} from "./tracked_stylesheets.mjs";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"shared-ux-states-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const web=file=>JSON.stringify(path.join(root,"apps/web",file));
const ID="11111111-1111-4111-8111-111111111111";
const T={
 en:{button:/^EN,/,retry:"Try again",signOut:"Sign out",refresh:"Refresh"},
 fr:{button:/^FR,/,retry:"Réessayer",signOut:"Se déconnecter",refresh:"Actualiser"}
};
let browser,assertions=0;const errors=[],failures=[];
const check=(ok,message)=>{assertions++;if(!ok)failures.push(message);};
try{
 for(const layout of ["workforce","platform"])check(/<AppShell[^>]*><ShellControls>(?:<PageLetterhead part="head"\/>)?\{children\}(?:<PageLetterhead part="foot"\/>)?<\/ShellControls><\/AppShell>/.test(await readFile(path.join(root,"apps/web/app",layout,"layout.tsx"),"utf8")),layout+" layout does not own the shell controls");
 const at=name=>path.join(temporary,name);
 await writeFile(at("loader.cjs"),`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 // Module class names are scoped by file, as Next does, so one screen's styles cannot reach another.
 await writeFile(at("css.cjs"),`module.exports=function(source){const name=require("node:path").basename(this.resourcePath),scope=name.endsWith(".module.css")?name.replace(/\\W/g,"_")+"__":"";const text=scope?source.replace(/\\/\\*[\\s\\S]*?\\*\\//g,"").replace(/\\.([A-Za-z_][\\w-]*)/g,(_,key)=>"."+scope+key):source;return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>"+JSON.stringify(scope)+"+String(key)});";};`);
 await writeFile(at("link.cjs"),`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,prefetch,...props},ref){return React.createElement("a",{...props,ref},children);});`);
 await writeFile(at("navigation.cjs"),'exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);const router={refresh(){},push(){},replace(){}};exports.useRouter=()=>router;');
 await writeFile(at("entry.tsx"),`import ${web("app/globals.css")};import React from "react";import {createRoot} from "react-dom/client";
import {AppShell} from ${web("components/app-shell/AppShell.tsx")};import {ShellControls} from ${web("components/app-shell/ShellControls.tsx")};
import {OperationsWorkbench} from ${web("components/OperationsWorkbench.tsx")};import {PharmacyWorkbench} from ${web("components/pharmacy/PharmacyWorkbench.tsx")};
import catalog from ${web("lib/operations-screen-catalog.json")};
const id=window.location.pathname.split("/").pop(),owner=catalog.modules.find(m=>m.id===id.slice(0,3)),screen=owner?.screens.find(s=>s.id===id);
const page=screen?<OperationsWorkbench moduleId={owner.id} screenId={id} name={screen.name} nameFr={screen.nameFr} action={screen.primaryAction} inputGroups={screen.dataInputGroups}/>:<PharmacyWorkbench screen={id}/>;
// The readable form token of a signed-in session: without it the frame says that the sign-in has ended.
document.cookie="__Host-synq_ops_csrf=synthetic-session;Secure;Path=/";
const state={signedIn:true,identityReady:true,staffId:${JSON.stringify(ID)},user:"SYNTHETIC USER",facility:"SYNTHETIC",statuses:{}};
createRoot(document.getElementById("root")).render(window.location.search==="?standalone"?page:<AppShell shell="workforce" state={state}><ShellControls>{page}</ShellControls></AppShell>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry:at("entry.tsx"),output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:at("loader.cjs")},{test:/\.css$/,use:at("css.cjs")}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),path.join(root,"apps/web/node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":at("link.cjs"),"next/navigation$":at("navigation.cjs")}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const bundle=await readFile(at("bundle.js"),"utf8");
 // The exact measuring function of the installed audit, not a copy.
 const audit=await readFile(path.join(root,"tests/e2e_installed_desktop_audit.cjs"),"utf8"),from=audit.indexOf("const measureView = "),to=audit.indexOf("const view = await bounded(",from);
 assert.ok(from>0&&to>from,"the installed audit no longer exposes measureView");
 const measureView=audit.slice(from+"const measureView = ".length,to).trim().replace(/;$/,"");

 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 for(const width of [320,1440])for(const lang of ["en","fr"]){
  const where=`${lang} ${width}px`,x=T[lang];
  let reply=[200,[]];
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();
  page.setDefaultTimeout(8000);page.on("pageerror",error=>errors.push(error.message));
  const stylesheets=await trackedStylesheets(root,page);
  await page.route("https://fixture.invalid/**",async route=>{
   const url=new URL(route.request().url()),answer=(status,body)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
   if(url.pathname.startsWith("/workforce/")){await route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body><script>window.process={env:{}}</script><div id="root"></div></body></html>'});return;}
   if(await stylesheets.serve(route,url))return;
   // The frame asks who is signed in; the page stays covered after a new sign-in until this answer names the same person.
   if(url.pathname==="/api/operations/auth/screen-lock"&&route.request().method()==="POST"){await answer(200,{state:"active",person:ID,expiresIn:900});return;}
   if(url.pathname.startsWith("/api/pharmacy/proxy/")){await answer(...reply);return;}
   const rel=url.pathname.replace("/api/operations/proxy/","");
   if(rel==="catalog"){await answer(200,[{id:"M21",steps:[]},{id:"M22",steps:[]}]);return;}
   if(/^M2[12]\/items$/.test(rel)){await answer(200,[{id:ID,cell:ID,facility:ID,module:rel.slice(0,3),recordType:rel.startsWith("M21")?"REQUISITION":"STOCK_ITEM",status:"REGISTERED",version:1,createdBy:ID,lastActor:ID,fields:{title:"SYNTHETIC ITEM",sku:"SYNTHETIC_SKU",stockClass:"GENERAL",unit:"UNIT"}}]);return;}
   await answer(403,{error:"synthetic_not_authorized"});
  });
  const account=()=>page.locator("[data-shell-profile]"),languages=()=>page.locator("[data-bar-lang]");
  const open=async screen=>{
   await page.goto("https://fixture.invalid/workforce/clinical/"+screen);
   await page.addScriptTag({content:bundle});
   // One menu in the bar holds both languages; below 360 px it is part of the account menu.
   if(width<360){await account().locator(":scope > summary").click();await account().getByRole("button",{name:x.button}).click();await account().locator(":scope > summary").click();}
   else{await languages().locator("summary").click();await languages().locator(`button[lang="${lang}"]`).click();}
   await page.waitForFunction(l=>document.documentElement.lang===l,lang);
   await page.waitForLoadState("networkidle");
  };
  const fits=async screen=>check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${screen} ${where}: the page scrolls sideways`);
  const content=page.locator("#app-content");

  // 1. Unavailable, denied and empty.
  const seen={},empty=lang==="fr"?/Rien à afficher/:/Nothing to show/;
  for(const [name,status,body] of [["unavailable",503,{error:"pharmacy_unavailable"}],["denied",403,{error:"permission_denied"}],["empty",200,[]]]){
   reply=[status,body];await open("M13-S06");
   // A read that got no answer is asked once more after a moment (lib/read-again.mjs); what the page says counts after that.
   await page.waitForFunction(()=>{const c=document.querySelector("#app-content");return c&&!c.querySelector('[data-list-read="reading"]');},undefined,{timeout:8000});await page.waitForLoadState("networkidle");
   seen[name]={unread:await content.locator("[data-list-read]").evaluateAll(list=>list.map(e=>e.dataset.listRead)),alerts:await content.getByRole("alert").count(),alert:(await content.getByRole("alert").allInnerTexts()).join(" "),retry:await content.getByRole("button",{name:x.retry}).count(),text:await content.innerText()};
   await fits("M13-S06 "+name);
  }
  check(empty.test(seen.empty.text),`M13-S06 ${where}: an empty list has no empty message`);
  check(seen.empty.unread.length===0&&seen.empty.alerts===0,`M13-S06 ${where}: an empty list is reported as a failure`);
  for(const name of ["unavailable","denied"]){
   check(!empty.test(seen[name].text),`M13-S06 ${where}: the ${name} list claims to be empty`);
   check(seen[name].alerts>0,`M13-S06 ${where}: ${name} raises no alert`);
  }
  check(seen.unavailable.unread.length>0&&seen.unavailable.unread.every(kind=>kind==="unavailable"),`M13-S06 ${where}: the list does not say unavailable (${seen.unavailable.unread})`);
  // A refused role closes the whole workspace behind the access message, so no list or command remains.
  check(seen.denied.unread.length===0,`M13-S06 ${where}: a refused role still sees a list`);
  check(seen.denied.alert!==seen.unavailable.alert,`M13-S06 ${where}: denied and unavailable give the same message`);
  check(seen.unavailable.retry===1&&seen.denied.retry===0,`M13-S06 ${where}: Try again belongs to an outage only (${seen.unavailable.retry}, ${seen.denied.retry})`);
  if(seen.unavailable.retry===1){
   reply=[503,{error:"pharmacy_unavailable"}];await open("M13-S06");
   const retry=content.getByRole("button",{name:x.retry});await retry.waitFor();
   reply=[200,[]];await retry.click();
   await content.getByText(empty).first().waitFor();
   check(await content.locator("[data-list-read]").count()===0&&await retry.count()===0,`M13-S06 ${where}: the outage stays after a successful retry`);
  }

  // 2. One owner for language and sign-out; the workflow action stays.
  await open("M21-S02");
  await content.getByRole("button",{name:x.refresh}).first().waitFor();
  check(await page.getByRole("button",{name:x.signOut}).count()===0,`M21-S02 ${where}: sign-out stands outside the account menu`);
  await account().locator(":scope > summary").click();
  check(await page.getByRole("button",{name:x.signOut}).count()===1,`M21-S02 ${where}: sign-out does not appear exactly once`);
  check(await content.locator(".ops-lang-switch, select:has(option[value=fr])").count()===0,`M21-S02 ${where}: the workbench repeats the language switch`);
  if(width>=360){await account().locator(":scope > summary").click();await languages().locator("summary").click();}
  check(await page.locator("header [data-bar-lang] button:visible, header [data-menu-lang] button:visible").count()===2,`M21-S02 ${where}: the shell language switch is missing`);
  await (width<360?account().locator(":scope > summary"):languages().locator("summary")).click();
  await fits("M21-S02");

  // 3. Panel headings, measured in the open record by the installed audit's own function.
  await content.getByRole("button",{name:/SYNTHETIC ITEM/}).first().click();
  // Query and measure in one browser evaluation: record refreshes can detach handles between protocol calls.
  const sizes=await page.evaluate(()=>Array.from(document.querySelectorAll("[class*=opsPanel] h3,[class*=opsPanel] h4,[class*=opsPanel] h5")).map(e=>[e.tagName,parseFloat(getComputedStyle(e).fontSize),e.textContent]));
  check(sizes.some(([tag])=>tag==="H3"),`M21-S02 ${where}: no panel h3 was measured`);
  for(const [tag,size,text] of sizes)check(size>=16,`M21-S02 ${where}: ${tag} "${text}" is ${size}px`);
  const headings=async()=>Object.fromEntries(Object.entries((await page.evaluate(`(${measureView})()`)).layout.visibleTextBelow20px).filter(([key])=>/^h[1-6]:/.test(key)));
  const clean=await headings();
  check(Object.keys(clean).every(key=>Number(key.split(":")[1])>=16),`M21-S02 ${where}: the audit finds small headings ${JSON.stringify(clean)}`);
  // Put back a 19px heading. French text sits in a translated wrapper; the audit must count that heading once either way.
  await page.evaluate(()=>{const h=document.createElement("h3");h.style.cssText="font-size:19px";h.innerHTML=document.documentElement.lang==="fr"?'<b lang="fr"><span style="font-size:19px!important">Titre</span></b>':"Heading";document.querySelector("#app-content").append(h);});
  const found=await headings();
  check(found["h3:19"]===(clean["h3:19"]??0)+1&&Object.keys(found).every(key=>key==="h3:19"||found[key]===clean[key]),`${where}: the audit reports one 19px heading as ${JSON.stringify(found)}`);
  stylesheets.verify();
  await context.close();
 }

 // Outside the shell there is no other owner, so the controls stay.
 const page=await browser.newPage();page.on("pageerror",error=>errors.push(error.message));
 await page.route("https://fixture.invalid/**",route=>route.fulfill(new URL(route.request().url()).pathname.startsWith("/workforce/")?{contentType:"text/html",body:'<!doctype html><html lang="en"><body><script>window.process={env:{}}</script><div id="root"></div></body></html>'}:{status:403,contentType:"application/json",body:'{"error":"synthetic_not_authorized"}'}));
 await page.goto("https://fixture.invalid/workforce/clinical/M21-S02?standalone");await page.addScriptTag({content:bundle});
 await page.locator(".ops-lang-switch").first().waitFor({timeout:8000});
 check(await page.getByRole("button",{name:"Sign out"}).count()===1,"a page without the shell lost its sign-out");
 assert.deepEqual(errors,[]);
 assert.deepEqual(failures,[]);
 console.log(`shared ux states: ${assertions} assertions passed`);
}finally{
 await browser?.close();
 await rm(temporary,{recursive:true,force:true});
}
