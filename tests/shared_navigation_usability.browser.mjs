import {homePath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),require=createRequire(import.meta.url);
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-workspace-recommendations-")),artifacts=path.join(temporary,"screenshots");await mkdir(artifacts);
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){return "const style=document.createElement('style');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};`);

 // Only framework navigation is substituted; actual shell, home, status filtering, language synchronization and CSS are imported.
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);if(event.defaultPrevented)return;if(event.currentTarget.target&&event.currentTarget.target!=="_self"||event.currentTarget.hasAttribute("download")){event.preventDefault();return;}event.preventDefault();if(event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;window.__queued=props.href;if(!window.__hold)window.__commit(props.href);}},children);});`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;exports.useRouter=()=>({refresh(){}});');
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {AppShell} from ${JSON.stringify(path.join(root,"apps/web/components/app-shell/AppShell.tsx"))};import {ModuleHome} from ${JSON.stringify(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"))};import {setShellLang} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/lang-sync.ts"))};function Fixture(){const [scenario,setScenario]=useState(null),[route,setRoute]=useState("/workforce");window.__scenario=value=>{setShellLang(value.language);history.replaceState({},"",value.route);setRoute(value.route);setScenario(value);};window.__commit=href=>{history.pushState({},"",href);setRoute(href);window.dispatchEvent(new Event("medicuria:navigation-change"));};if(!scenario)return <p>Fixture</p>;const shell=route.startsWith("/platform")?"platform":"workforce";return <AppShell key={shell} shell={shell} state={{signedIn:true,identityReady:true,user:"Synthetic staff",facility:"Synthetic facility",statuses:scenario.statuses}}>{scenario.home?<ModuleHome scope="workforce" state={{signedIn:true,identityReady:true,user:"Synthetic staff",facility:"Synthetic facility",statuses:scenario.statuses}}/>:<><h1>Existing workspace</h1><label>Draft<input id="draft" defaultValue="SYNTHETIC UNSENT"/></label></>}</AppShell>;}document.addEventListener("click",event=>{if(window.__veto&&event.target.closest("a"))event.preventDefault();},true);window.__intents=[];window.addEventListener("medicuria:navigation-intent",event=>window.__intents.push(event.detail));createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js",publicPath:"/"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const catalog=JSON.parse(await readFile(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
 const modules=catalog.groups.flatMap(group=>group.modules),screen=id=>modules.flatMap(module=>module.screens).find(s=>s.id===id);
 const cases=[{role:"doctor",id:"M04-S02",statuses:{M04:"check",M05:"check",M06:"check",M01:"check"}},{role:"nurse",id:"M09-S02",statuses:{M09:"available",M10:"check",M05:"check",M01:"check"}},{role:"pharmacist",id:"M13-S02",statuses:{M13:"available",M11:"role",M05:"check",M01:"check"}},{role:"laboratory",id:"M11-S03",statuses:{M11:"available",M13:"role",M05:"check",M01:"check"}},{role:"accountant",id:"M19-S03",statuses:{M19:"available",M20:"check",M05:"check",M01:"check"}},{role:"platform-admin",id:"M38-S02",shell:"platform",statuses:{M38:"available",M39:"check",M40:"check"}}];
 browser=await playwright.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 for(const width of [320,1440])for(const language of ["en","fr"])for(const item of cases){
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on("pageerror",error=>errors.push(error.name));
  await page.route("https://fixture.invalid/**",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html><meta charset="utf-8"><style>html,body{margin:0;font-family:system-ui}*{box-sizing:border-box}:root{--canvas:#f7f5f0;--surface:#fff;--text:#172b4d;--navy:#073656;--muted:#475569;--border:#cbd2d5;--focus:#1664d4;--subtle:#f1f4f6;--action:#1664d4}</style><script>window.process={env:{}}</script><div id="root"></div></html>'}));
  await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
  const route=screen(item.id).route;
  await page.evaluate(item=>window.__scenario(item),{...item,language,route});
  await page.locator(`div.shell[lang="${language}"]`).waitFor();
  // Current workspace and module breadcrumb preserve the actual task, including billing query intents.
  const chooser=page.locator("nav.areaNav a[aria-current=page]");
  if(await chooser.count())assert.equal(await chooser.getAttribute("href"),route,`${item.role} current workspace preserves active task`);
  const moduleCrumb=page.locator("nav.crumbs li a").last();
  assert.equal(await moduleCrumb.getAttribute("href"),route,`${item.role} breadcrumb does not reset to default task`);assertions++;
  if(await chooser.count()){
   await page.locator("nav.areaNav summary").click();
   const currentModule=modules.find(module=>module.screens.some(s=>s.id===item.id));
   for(const link of await page.locator("nav.areaNav a").all()){
    const href=await link.getAttribute("href");
    if(href===route)continue;
    assert.ok(modules.some(module=>module.id!==currentModule.id&&module.screens[0].route===href),"fresh module entries remain unchanged");
   }
   await chooser.focus();await chooser.press("Enter");
   assert.equal(await page.evaluate(()=>document.activeElement?.id==="app-content"),false,"same-path active workspace never steals focus");
   assert.equal(await page.locator("#draft").inputValue(),"SYNTHETIC UNSENT");assertions++;
  }
  // Cancelled ordinary navigation must not queue focus, emit intent, change route or discard a draft.
  // The M38 canonical task opens in the workforce shell even for a platform administrator.
  const home=route.startsWith("/platform")?"/platform":homePath(item.id.split("-")[0])+"#app-content";
  const homeLink=page.locator("header").getByRole("link",{name:"Medicuria",exact:true});
  assert.equal(await homeLink.getAttribute("href"),home);
  if(item.role==="platform-admin")assert.equal(await page.locator('header nav a[href="/platform"]').count(),1);
  await page.locator("#draft").focus();
  const intents=await page.evaluate(()=>window.__intents.length);
  await page.evaluate(()=>window.__veto=true);await homeLink.dispatchEvent("click",{button:0});
  assert.equal(await page.evaluate(()=>location.pathname+location.search),route);
  assert.equal(await page.locator("#draft").inputValue(),"SYNTHETIC UNSENT");
  assert.equal(await page.locator("#draft").evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.evaluate(()=>window.__intents.length),intents);await page.evaluate(()=>window.__veto=false);assertions++;
  // Modified clicks retain current context/focus and do not queue a current-tab transition.
  for(const modifier of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1}])await homeLink.dispatchEvent("click",{button:0,...modifier});
  assert.equal(await page.evaluate(()=>location.pathname+location.search),route);
  assert.equal(await page.evaluate(()=>window.__intents.length),intents);assertions++;
  await homeLink.evaluate(element=>element.target="_blank");await homeLink.dispatchEvent("click",{button:0});
  assert.equal(await page.evaluate(()=>location.pathname+location.search),route);assert.equal(await page.evaluate(()=>window.__intents.length),intents);
  await homeLink.evaluate(element=>element.removeAttribute("target"));assertions++;
  await page.locator("#draft").focus();
  await page.evaluate(route=>{window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:route+"#context"}));window.__commit(route+"#context");},route);
  assert.equal(await page.locator("#draft").evaluate(element=>element===document.activeElement),true,"same-path screen/query/hash keeps focus");
  await page.evaluate(route=>window.__commit(route),route);assertions++;
  // A cancelled or superseded one-use focus hint never survives Back or a different transition.
  for(const cancellation of ["back","mismatch","external","unregistered"]){
   await page.evaluate(()=>window.__hold=true);await homeLink.focus();await homeLink.press("Enter");
   await page.evaluate(kind=>{
    if(kind==="back")window.dispatchEvent(new PopStateEvent("popstate"));
    if(kind==="mismatch")window.__commit("/workforce/patients/patient-search");
    if(kind==="external"||kind==="unregistered")window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:kind==="external"?"https://elsewhere.invalid/workforce":"/workforce/unregistered-record"}));
   },cancellation);
   if(cancellation==="mismatch")await page.waitForFunction(()=>location.pathname==="/workforce/patients/patient-search");
   await page.evaluate(()=>{window.__commit(window.__queued);window.__hold=false;});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.equal(await page.evaluate(()=>document.activeElement?.id==="app-content"),false,cancellation+" clears queued focus");
   await page.evaluate(value=>window.__scenario(value),{...item,language,route});assertions++;
  }
  // Actual keyboard navigation may focus content only after the destination pathname commits.
  await page.evaluate(()=>window.__hold=true);await homeLink.focus();await homeLink.press("Enter");
  assert.equal(await page.evaluate(()=>location.pathname+location.search),route);
  assert.equal(await homeLink.evaluate(e=>e===document.activeElement),true);
  await page.evaluate(()=>{window.__commit(window.__queued);window.__hold=false;});
  await page.waitForFunction(()=>document.activeElement?.id==="app-content");
  assert.equal(await page.evaluate(()=>location.pathname+location.search+location.hash),home);assertions++;
  // Mobile drawer closes after an actual area route and focus leaves its now-hidden links.
  if(width===320){
   if(item.role==="platform-admin"){
    assert.deepEqual(await page.locator("#app-sidebar nav a").evaluateAll(nodes=>nodes.map(a=>a.getAttribute("href"))),[home,screen("M38-S01").route]);
    const platformLink=page.locator('header nav a[href="/platform"]');
    await platformLink.focus();await platformLink.press("Enter");
    await page.waitForFunction(()=>location.pathname==="/platform"&&document.activeElement?.id==="app-content");
   }
   await page.locator('header button[aria-controls="app-sidebar"]').click();
   const area=page.locator("#app-sidebar nav a").nth(1);await area.focus();await area.press("Enter");
   await page.waitForFunction(()=>document.activeElement?.id==="app-content");
   assert.equal(await page.locator('header button[aria-controls="app-sidebar"]').getAttribute("aria-expanded"),"false");assertions++;
  }
  if(item.role==="nurse"){
   const statuses={M04:"check",M05:"check",M09:"check",M10:"check",M01:"check",M28:"check"};
   await page.evaluate(value=>window.__scenario(value),{language,route:"/workforce",home:true,statuses});
   await page.locator(`[data-shell-home][lang="${language}"]`).waitFor();
   const more=page.locator("details.moreStarts");await more.locator("summary").waitFor();
   assert.equal(await more.getAttribute("open"),null);
   const taskHrefs=links=>links.evaluateAll(nodes=>nodes.map(link=>link.getAttribute("href")));
   const primary=page.locator('[data-shell-home] a.task:not(details a)');
   assert.deepEqual(await taskHrefs(primary),["M05-S01","M04-S01"].map(id=>screen(id).route));
   assert.deepEqual(await taskHrefs(more.locator("a.task")),["M10-S01","M09-S01","M01-S01","M28-S01"].map(id=>screen(id).route));
   const summary=more.locator("summary");await summary.focus();await summary.press("Enter");
   await more.locator('a[href="/workforce/medication-administration/medication-administration-record"]').waitFor();
   assert.ok((await more.innerText()).includes(language==="fr"?"L’accès est décidé à l’ouverture de la tâche.":"Access is decided when you open a task."));
   assert.equal(await summary.evaluate(e=>getComputedStyle(e).fontSize),"16px");assert.ok(await summary.evaluate(e=>e.getBoundingClientRect().height>=44));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assertions++;
   const round=more.locator('a[href="/workforce/medication-administration/medication-administration-record"]');await round.focus();await round.press("Enter");
   await page.waitForFunction(()=>document.activeElement?.id==="app-content");assert.equal(await page.evaluate(()=>location.pathname),"/workforce/medication-administration/medication-administration-record");assertions++;
   await page.evaluate(value=>window.__scenario(value),{language,route:"/workforce",home:true,statuses:{...statuses,M09:"role",M10:"off"}});
   await page.waitForFunction(()=>!document.querySelector('a[href="/workforce/medication-administration/medication-administration-record"]'));
   assert.equal(await page.locator('[data-shell-home] a[href="/workforce/nursing/ward-nursing-worklist"]').count(),0);assertions++;
   await page.evaluate(value=>window.__scenario(value),{language,route:"/workforce",home:true,statuses:{M09:"available"}});
   await page.waitForFunction(()=>!document.querySelector("details.moreStarts"));assertions++;
  }
  if(item.role==="platform-admin"){
   await page.evaluate(value=>window.__scenario(value),{language,route:"/workforce",home:true,statuses:{M39:"available",M05:"check"}});
   const platform=page.locator('[data-shell-home] a[href="/platform"]');await platform.waitFor();await platform.focus();await platform.press("Enter");
   await page.waitForFunction(()=>document.activeElement?.id==="app-content");assert.equal(await page.evaluate(()=>location.pathname),"/platform");assertions++;
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({roleWidthLanguageScenarios:cases.length*4,assertions,reactMode:"development StrictMode",clinicalWrites:0,liveHospitalIntegration:false}));
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
