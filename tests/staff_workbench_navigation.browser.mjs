/**
 * Moving between staff workbenches in a real browser with invented answers: one heading, no repeated menu, no codes, and nothing is
 * changed.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import {screenIdForHref} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-staff-workbench-navigation-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){return "const style=document.createElement('style');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};`);

 // Only framework navigation is substituted; the real OperationsWorkbench,
 // specialized panels, language synchronization and existing CSS are compiled.
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);event.preventDefault();}},children);});`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);exports.useParams=()=>({});const router={refresh(){},push(){},replace(){},prefetch(){}};exports.useRouter=()=>router;');
 await writeFile(entry,`
import React from "react";
import {createRoot} from "react-dom/client";
import {BillingWorkbench} from "@workbench/billing-and-cashier/BillingWorkbench.tsx";
import {DrawnInsurance} from "@workbench/billing-and-cashier/cx/InsuranceRoute.tsx";
import {PrivacyWorkbench} from "@workbench/privacy/PrivacyWorkbench.tsx";
import {ScreensWorkbench} from "@workbench/identity-and-access/ScreensWorkbench.tsx";
import {GrantAdminWorkbench} from "@workbench/identity-and-access/GrantAdminWorkbench.tsx";
import {AuditWorkbench} from "@workbench/audit/AuditWorkbench.tsx";
import {IntegrationWorkbench} from "@workbench/integrations/IntegrationWorkbench.tsx";
import {M36Workbench} from "@workbench/devices-and-gateways/M36Workbench.tsx";
import {NotificationWorkbench} from "@workbench/notifications/NotificationWorkbench.tsx";
import {AnFrame} from "@workbench/analytics/ui.tsx";
import {ShellControls} from "@workbench/app-shell/ShellControls.tsx";
import {NutritionFrame} from "@workbench/nutrition/ui.tsx";
const hosts=[
  <BillingWorkbench initial="S01"/>,
  <DrawnInsurance page="cover"/>,
  <PrivacyWorkbench screen="M32-S01"/>,
  <ScreensWorkbench screen="M33-S01"/>,
  <GrantAdminWorkbench screen="M33-S03"/>,
  <AuditWorkbench screen="M34-S01"/>,
  <IntegrationWorkbench screen="M35-S01"/>,
  <M36Workbench screen="M36-S01"/>,
  <NotificationWorkbench screen="M37-S01"/>,
  <AnFrame active="dashboard" title="db.title" intro="db.intro"><p>Fixture</p></AnFrame>,
  <NutritionFrame active="worklist" title="wl.title" intro="wl.intro"><p>Fixture</p></NutritionFrame>
];
createRoot(document.getElementById("root")).render(<ShellControls>{hosts[Number(new URL(location.href).searchParams.get("host"))]}</ShellControls>);
`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{"@workbench":path.join(root,"apps/web/components"),react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});


 const context=await browser.newContext();const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));let apiGets=0;
 await page.route("https://fixture.invalid/**",async route=>{const request=route.request(),url=new URL(request.url());assert.equal(request.method(),"GET","fixture must never mutate");if(url.pathname.startsWith("/api/")){apiGets++;await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"fixture_service_unavailable"})});}else await route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="root"></div>'});});
 const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
 for(let host=0;host<11;host++)for(const lang of ["en","fr"])for(const width of [320,1440]){
  await context.clearCookies({name:"synq_lang"});await page.setViewportSize({width,height:1000});await page.goto("https://fixture.invalid/workforce?host="+host+"&lang="+lang);
  await page.evaluate(language=>{localStorage.clear();localStorage.setItem("synq_lang",language);},lang);await page.addScriptTag({content:bundle});
  await page.locator("h1").first().waitFor();await page.waitForFunction(language=>document.documentElement.lang===language,lang);
  const h=page.locator("h1").first();assert.ok((await h.textContent()).trim());
  const header=h.locator('xpath=..');if(host<9)assert.equal(await header.locator("p").filter({hasText:/^Medicuria$/}).count(),0,"no duplicate brand-only eyebrow");assert.doesNotMatch(await header.textContent(),/M\d{2}(?:-S\d{2})?|G-S\d{2}/,"technical header code");
  // Billing is drawn pages only (22 December 2026): no strip of its own pages, no old screen; the menu opens them.
  if(host===0){assert.equal(await page.locator('[data-screen-id="M19-S01"]').count(),0);assert.ok(await page.locator('.cx-head h1').count()>=1,"the drawn heading card");}
  // Every other page: the menu of the application moves between the pages, so none carries a strip of links of its own that repeats it
  // (one menu, 7 December 2026): the pages stand here as they do inside the application. A link inside a page shows words and leads to a page the menu knows.
  assert.equal(await page.locator('nav').count(),0,'host '+host+' does not repeat the menu');
  for(const link of await page.locator('a[href^="/workforce"]').all()){
   assert.doesNotMatch(await link.textContent(),/M\d{2}(?:-S\d{2})?/,'technical link text');assert.ok(screenIdForHref(await link.getAttribute('href')),'host '+host+' links to a page of the application');
  }
  assert.doesNotMatch(await page.locator('#root').innerText(),/\bM\d{2}(?:-S\d{2})?\b/,'host '+host+' shows no technical code');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'fixture overflow '+host+' '+lang+' '+width);assertions++;console.log(JSON.stringify({host,lang,width,passed:true}));
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({groups:assertions,apiGets,domainWrites:0,limits:"Controlled real React components and CSS; no full AppShell, database, installed auth or production qualification."}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
