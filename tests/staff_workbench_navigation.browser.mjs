import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"synqoria-staff-workbench-navigation-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){return "const style=document.createElement('style');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};`);

 // Only framework navigation is substituted; the real OperationsWorkbench,
 // specialized panels, language synchronization and existing CSS are compiled.
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);event.preventDefault();}},children);});`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;exports.useRouter=()=>({refresh(){}});');
 await writeFile(entry,"import React from \"react\";import {createRoot} from \"react-dom/client\";import {BillingWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/m19/BillingWorkbench.tsx\";import {InsuranceWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/insurance/InsuranceWorkbench.tsx\";import {PrivacyWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/privacy/PrivacyWorkbench.tsx\";import {ScreensWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/m33/ScreensWorkbench.tsx\";import {GrantAdminWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/m33/GrantAdminWorkbench.tsx\";import {AuditWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/audit/AuditWorkbench.tsx\";import {IntegrationWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/integrations/IntegrationWorkbench.tsx\";import {M36Workbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/m36/M36Workbench.tsx\";import {NotificationWorkbench} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/notifications/NotificationWorkbench.tsx\";import {AnFrame} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/analytics/ui.tsx\";import {NutritionFrame} from \"C:/Users/Flex Network/.codex/worktrees/synqoria-platform-ui/repo/apps/web/components/nutrition/ui.tsx\";const hosts=[<BillingWorkbench initial=\"S01\"/>,<InsuranceWorkbench screen=\"M20-S01\"/>,<PrivacyWorkbench screen=\"M32-S01\"/>,<ScreensWorkbench screen=\"M33-S01\"/>,<GrantAdminWorkbench screen=\"M33-S03\"/>,<AuditWorkbench screen=\"M34-S01\"/>,<IntegrationWorkbench screen=\"M35-S01\"/>,<M36Workbench screen=\"M36-S01\"/>,<NotificationWorkbench screen=\"M37-S01\"/>,<AnFrame active=\"dashboard\" title=\"db.title\" intro=\"db.intro\"><p>Fixture</p></AnFrame>,<NutritionFrame active=\"worklist\" title=\"wl.title\" intro=\"wl.intro\"><p>Fixture</p></NutritionFrame>];createRoot(document.getElementById(\"root\")).render(hosts[Number(new URL(location.href).searchParams.get(\"host\"))]);");
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});


 const context=await browser.newContext();const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));let apiGets=0;
 await page.route("https://fixture.invalid/**",async route=>{const request=route.request(),url=new URL(request.url());assert.equal(request.method(),"GET","fixture must never mutate");if(url.pathname.startsWith("/api/")){apiGets++;await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"fixture_service_unavailable"})});}else await route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="root"></div>'});});
 const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
 for(let host=0;host<11;host++)for(const lang of ["en","fr"])for(const width of [320,1440]){
  await context.clearCookies({name:"synq_lang"});await page.setViewportSize({width,height:1000});await page.goto("https://fixture.invalid/workforce?host="+host+"&lang="+lang);
  await page.evaluate(language=>{localStorage.clear();localStorage.setItem("synq_lang",language);},lang);await page.addScriptTag({content:bundle});
  await page.locator("h1").first().waitFor();await page.waitForFunction(language=>document.documentElement.lang===language,lang);
  const h=page.locator("h1").first();assert.ok((await h.textContent()).trim());
  const header=h.locator('xpath=..');if(host<9)assert.equal(await header.locator("p").filter({hasText:/^SYNQORIA$/}).count(),0,"no duplicate brand-only eyebrow");assert.doesNotMatch(await header.textContent(),/M\d{2}(?:-S\d{2})?|G-S\d{2}/,"technical header code");
  if(host===0){const tabs=page.locator('[role="tablist"] [role="tab"]');assert.equal(await tabs.count(),8);assert.doesNotMatch((await tabs.allTextContents()).join(' '),/S0[1-7]\s*·/);assert.equal(await page.locator('[data-screen-id="M19-S01"]').count(),1);}
  else{
   const nav=page.locator('nav').first();assert.ok(await nav.getAttribute('aria-label'));const label=await nav.getAttribute('aria-label');if(host<9)assert.ok(lang==='fr'?/Tâches/.test(label):/tasks/.test(label));
   assert.doesNotMatch(await nav.textContent(),/M\d{2}-S\d{2}/);const links=nav.locator('a');assert.ok(await links.count()>=2);assert.equal(await nav.locator('a[aria-current="page"]').count(),1);
   if(host===2||host===5)for(const href of await links.evaluateAll(items=>items.map(a=>a.getAttribute('href'))))assert.match(href,/^\/workforce\/clinical\/M(32|34)-S\d{2}$/);
   if(host===9||host===10){const active=nav.locator('[aria-current="page"]');assert.equal(await active.evaluate(el=>el.tagName),'A');assert.equal(await active.isVisible(),true);}
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'fixture overflow '+host+' '+lang+' '+width);assertions++;console.log(JSON.stringify({host,lang,width,passed:true}));
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({groups:assertions,apiGets,domainWrites:0,limits:"Controlled real React components and CSS; no full AppShell, database, installed auth or production qualification."}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
