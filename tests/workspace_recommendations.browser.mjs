import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-workspace-recommendations-")),artifacts=path.join(temporary,"screenshots");await mkdir(artifacts);
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){return "const style=document.createElement('style');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};`);

 // Only framework navigation is substituted; actual shell, home, status filtering, language synchronization and CSS are imported.
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);event.preventDefault();}},children);});`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;exports.useRouter=()=>({refresh(){}});');
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {AppShell} from ${JSON.stringify(path.join(root,"apps/web/components/app-shell/AppShell.tsx"))};import {ModuleHome} from ${JSON.stringify(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"))};function Fixture(){const [scenario,setScenario]=useState(null);window.__render=value=>{history.replaceState({},"",value.route);setScenario(value);};if(!scenario)return <p>Fixture</p>;const state={identityReady:true,signedIn:true,user:"Synthetic staff",facility:"Synthetic facility",statuses:scenario.statuses};return <AppShell key={scenario.key} shell={scenario.scope} state={state}>{scenario.home?<ModuleHome scope={scenario.scope} state={state}/>:<h1>Existing task</h1>}</AppShell>;}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js",publicPath:"/"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const scenarios=[{name:"pharmacy",scope:"workforce",statuses:{M24:"role",M05:"check",M11:"check",M12:"check",M13:"available",M02:"check",M01:"check",M28:"check"},ids:["M13-S01"],module:"M13",area:"diagnostics"},{name:"nurse",scope:"workforce",statuses:{M05:"check",M10:"available",M09:"available",M13:"role"},ids:["M10-S01","M09-S01"],module:"M10",entry:"M09",area:"clinical"},{name:"laboratory",scope:"workforce",statuses:{M11:"available",M12:"check",M13:"check",M05:"check"},ids:["M11-S01"],module:"M11",area:"diagnostics"},{name:"admin",scope:"platform",statuses:{M39:"check",M40:"available",M34:"check",M13:"available"},ids:["M40-S01"],module:"M40",area:"platform"},{name:"check-only",scope:"workforce",statuses:{M05:"check",M13:"check",M01:"check",M28:"check"},ids:["M05-S01","M01-S01"],module:"M13",area:"diagnostics"}];
 scenarios.push({name:"analytics",scope:"workforce",statuses:{M28:"available",M01:"check"},ids:["M28-S01"],module:"M28",area:"platform"});
 scenarios.push({name:"platform-workforce",scope:"workforce",statuses:{M39:"available",M01:"check",M28:"check",M05:"check"},ids:[],module:"M39",area:"platform"});
 const catalog=JSON.parse(await readFile(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8")),screens=catalog.groups.flatMap(g=>g.modules).flatMap(m=>m.screens),route=id=>screens.find(s=>s.id===id).route;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 for(const width of [320,1440])for(const lang of ["en","fr"])for(const scenario of scenarios){
  const context=await browser.newContext({viewport:{width,height:1000}});await context.addInitScript(lang=>localStorage.setItem("synq_lang",lang),lang);const page=await context.newPage();const requests=[];page.on("request",request=>{if(request.url().includes("/api/")){assert.equal(request.method(),"GET","home only reads");requests.push(request.url());}});page.on("pageerror",error=>errors.push(error.message));
  await page.route("https://fixture.invalid/**",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;font-family:system-ui}*{box-sizing:border-box}:root{--canvas:#f7f5f0;--surface:#fff;--text:#172b4d;--navy:#073656;--muted:#475569;--border:#cbd2d5;--focus:#1664d4;--subtle:#f1f4f6;--action:#1664d4}</style></head><body><script>window.process={env:{}}</script><div id="root"></div></body></html>'}));
  await page.route("**/api/operations/proxy/M29/facility-profile/display",route=>route.fulfill({status:404,json:{error:"profile_not_configured"}}));
  await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
  await page.evaluate(scenario=>window.__render({...scenario,home:true,route:scenario.scope==="platform"?"/platform":"/workforce",key:"home"}),scenario);await page.locator(`[data-shell-home="${scenario.scope}"][lang="${lang}"]`).waitFor();
  const tasks=page.locator('[data-shell-home] a.task:not(details a)');assert.deepEqual(await tasks.evaluateAll(nodes=>nodes.map(node=>node.getAttribute("href"))),scenario.ids.map(route));assertions++;
  const workspace=page.locator("[data-shell-home]");
  const taskArea=await workspace.locator('section[aria-labelledby="workspace-tasks"]').boundingBox();
  const resources=await workspace.locator("aside").boundingBox();
  const overview=workspace.locator('section[aria-labelledby="workspace-overview"]');
  assert.ok(taskArea && resources && resources.y >= taskArea.y + taskArea.height - 1);
  if (await overview.count()) {
   const facts=await overview.boundingBox();
   assert.ok(facts && resources.y >= facts.y + facts.height - 1);
   if (width === 1440) {
    assert.ok(facts.x >= taskArea.x + taskArea.width - 1);
    assert.ok(Math.abs(facts.y - taskArea.y) <= 1);
   } else {
    assert.ok(facts.y >= taskArea.y + taskArea.height - 1);
   }
  }
  assertions++;
  if(["pharmacy","platform-workforce"].includes(scenario.name)){await page.waitForTimeout(40);assert.deepEqual(requests.filter(url=>["/api/registry/proxy/page","/api/analytics/proxy/dashboard"].includes(new URL(url).pathname)),[],"unrelated registry and analytics overview reads stay suppressed; role worklists have their own reads");assert.equal(await page.locator(".overview").count(),0);assertions++;}
  if(["check-only","analytics"].includes(scenario.name)){
   const confirmed=scenario.name==="analytics";
   const expected=confirmed?"/api/analytics/proxy/dashboard":"/api/registry/proxy/page";
   const excluded=confirmed?"/api/registry/proxy/page":"/api/analytics/proxy/dashboard";
   await page.waitForFunction(()=>document.querySelectorAll(".overviewPanel").length===1);
   await page.waitForFunction(path=>performance.getEntriesByType("resource").some(entry=>new URL(entry.name).pathname===path),expected);
   assert.ok(requests.some(url=>new URL(url).pathname===expected));
   assert.ok(!requests.some(url=>new URL(url).pathname===excluded));
   if(!confirmed)assert.equal(await page.locator('[data-shell-home] details a[href="'+route("M28-S01")+'"]').count(),1);
   assertions++;
  }
  if(scenario.name==="platform-workforce"){assert.equal(await page.getByRole("link",{name:lang==="fr"?"Ouvrir l’espace plateforme":"Open platform workspace",exact:true}).getAttribute("href"),"/platform");assert.equal(await page.locator(".empty").count(),0);assertions++;}
  if(["pharmacy","laboratory"].includes(scenario.name)){
   const taskIcon=scenario.name==="pharmacy"?"svg.lucide-package":"svg.lucide-flask-conical";
   assert.equal(await tasks.first().locator(taskIcon).count(),1);
   assertions++;
  }
  const note=lang==="fr"?"L’accès est décidé à l’ouverture de la tâche.":"Access is decided when you open a task.";assert.equal(await page.locator(".sectionHeading").getByText(note,{exact:true}).count(),scenario.name==="check-only"?1:0);assertions++;
  if(scenario.ids.length)assert.equal(await page.locator('[data-shell-home] a.task:not(details a) strong').first().evaluate(node=>getComputedStyle(node).fontSize),"16px");assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assertions++;
  if(width===320)await page.getByRole("button",{name:lang==="fr"?"Menu":"Menu",exact:true}).click();
  const group=catalog.groups.find(g=>g.id===scenario.area);
  const areaName=scenario.name==="analytics"?(lang==="fr"?"Analyses et rapports":"Analytics and reports"):group[lang];
  const areaLink=page.locator("#app-sidebar").getByRole("link",{name:areaName,exact:true});if(scenario.name!=="platform-workforce")assert.equal(await areaLink.getAttribute("href"),route((scenario.entry??scenario.module)+"-S01"));assertions++;
  if(width===320)await page.getByRole("button",{name:lang==="fr"?"Fermer le menu":"Close menu",exact:true}).click();
  if(scenario.name==="pharmacy"){
   await page.route("**/api/hr/proxy/gate/access",request=>request.fulfill({json:{self:true,attendant:false,workday:false}}));
   const attendanceRead=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/hr/proxy/gate/access");
   await page.evaluate(scenario=>window.__render({...scenario,statuses:{...scenario.statuses,M24:"available"},home:true,route:"/workforce",key:"staff-access"}),scenario);
   await page.getByRole("region",{name:lang==="fr"?"Présence du personnel":"Staff attendance"}).waitFor();
   await attendanceRead;
   assert.ok(requests.some(url=>new URL(url).pathname==="/api/hr/proxy/gate/access")&&requests.filter(url=>new URL(url).pathname.startsWith("/api/hr/")).every(url=>["gate/access","leave-requests","changes","payment-account-changes","attendance/overlaps"].some(endpoint=>new URL(url).pathname==="/api/hr/proxy/"+endpoint)),JSON.stringify(requests.filter(url=>new URL(url).pathname.startsWith("/api/hr/"))));assertions++;
  }
  if(scenario.name==="pharmacy"&&lang==="fr")await page.screenshot({path:path.join(artifacts,`pharmacy-fr-${width}.png`),fullPage:true});
  const current=catalog.groups.flatMap(g=>g.modules).find(m=>m.id===scenario.module),task=current.screens[1]??current.screens[0];await page.evaluate(({scenario,path})=>window.__render({...scenario,home:false,route:path,key:"task"}),{scenario,path:task.route});await page.getByRole("heading",{name:"Existing task"}).waitFor();
  if(width===320)await page.getByRole("button",{name:"Menu",exact:true}).click();assert.equal(await page.locator('#app-sidebar a[aria-current="page"]').getAttribute("href"),task.route);assertions++;
  if(width===320)await page.getByRole("button",{name:lang==="fr"?"Fermer le menu":"Close menu",exact:true}).click();
  const allowed=catalog.groups.find(g=>g.id===scenario.area).modules.filter(m=>["available","check"].includes(scenario.statuses[m.id]));if(allowed.length>1&&scenario.name!=="platform-workforce"){const chooser=page.locator("nav.areaNav details");await chooser.locator("summary").click();const hrefs=await chooser.locator("a").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("href")));for(const module of allowed)assert.ok(hrefs.includes(module.id===current.id?task.route:module.screens[0].route));assert.equal(hrefs[0],task.route);assertions++;}
  await context.close();
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"actual_React_StrictMode_workspace_recommendations",scenarios:scenarios.length*4,assertions,artifactDirectory:artifacts,liveHospitalIntegration:false}));
}finally{await browser?.close();await rm(path.join(temporary,"bundle.js"),{force:true});}
