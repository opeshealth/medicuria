/**
 * The transport and mortuary pages in a real browser with invented answers: readable, usable on small screens, and a refusal is
 * explained.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import { screenEvidenceName } from "./helpers/screen-evidence-name.cjs";
import assert from "node:assert/strict";
import {trackedStylesheets} from "./tracked_stylesheets.mjs";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-transport-mortuary-presentation-")),artifacts=path.join(temporary,"screenshots");await mkdir(artifacts);
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){return "const style=document.createElement('style');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};`);

 // Only framework navigation is substituted; actual shell, home, status filtering, language synchronization and CSS are imported.
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);event.preventDefault();}},children);});`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);const router={refresh(){},push(){},replace(){},prefetch(){}};exports.useRouter=()=>router;');
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {OperationsWorkbench} from ${JSON.stringify(path.join(root,"apps/web/components/OperationsWorkbench.tsx"))};import {TransportBoardPanel} from ${JSON.stringify(path.join(root,"apps/web/components/transport/TransportBoardPanel.tsx"))};import {MortuaryWorkbench} from ${JSON.stringify(path.join(root,"apps/web/components/MortuaryWorkbench.tsx"))};import transportStyles from ${JSON.stringify(path.join(root,"apps/web/components/transport/transport-workspace.module.css"))};import ops from ${JSON.stringify(path.join(root,"apps/web/lib/operations-screen-catalog.json"))};import mortuary from ${JSON.stringify(path.join(root,"apps/web/lib/mortuary-screen-catalog.json"))};function Fixture(){const [id,setId]=useState(null);window.__screen=setId;if(!id)return <p>Fixture</p>;if(id.startsWith("M25")){const screen=ops.modules.find(m=>m.id==="M25").screens.find(s=>s.id===id);return <div className={transportStyles.workspace}><OperationsWorkbench key={id} moduleId="M25" screenId={id} name={screen.name} nameFr={screen.nameFr} action={screen.primaryAction} inputGroups={screen.dataInputGroups}><TransportBoardPanel screenId={id}/></OperationsWorkbench></div>;}const screen=mortuary.screens.find(s=>s.id===id);return <MortuaryWorkbench key={id} screenId={id} name={screen.name} nameFr={screen.nameFr} primaryAction={screen.primaryAction}/>;}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 let denied=false,deniedCode="capability_denied",deniedStatus=403,networkFailure=false,posts=0;
 const ids=["M25","M27"].flatMap(id=>[1,2,3,4,5].map(n=>id+"-S0"+n));
 for(const width of [320,1440])for(const lang of ["en","fr"]){
  const context=await browser.newContext({viewport:{width,height:1100}});await context.addInitScript(lang=>localStorage.setItem("synq_lang",lang),lang);const page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));const sheets=await trackedStylesheets(root,page);
  await page.route("https://fixture.invalid/**",async route=>{const request=route.request(),url=new URL(request.url());if(await sheets.serve(route,url))return;if(url.pathname.startsWith("/api/")){if(request.method()!=="GET"){posts++;await route.fulfill({status:403,contentType:"application/json",body:'{"error":"fixture_write_denied"}'});return;}let data=[];
   if(networkFailure){await route.abort("failed");return;}
   if(denied){await route.fulfill({status:deniedStatus,contentType:"application/json",body:JSON.stringify({error:deniedCode})});return;}
   if(url.pathname.endsWith("/catalog"))data=[{id:"M25",steps:[]}];else if(url.pathname.endsWith("/transport/board"))data={gpsProvider:"NOT_CONFIGURED",trips:[],vehicles:[]};else if(url.pathname.endsWith("/cases/reports/summary"))data={generatedAt:"2026-11-29T00:00:00Z",totalCases:0,byState:{},occupiedBays:0,awaitingReleaseAuthorization:0,activeLegalHolds:0,oldestUnreleasedReceivedAt:null};
   await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(data)});return;}
   await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;font-family:system-ui;font-size:16px}*{box-sizing:border-box}#root{padding:16px}</style></head><body><div id="root"></div></body></html>'});
  });
  // The working screens stand behind the drawn registers, one step away (DrawnOrClassic).
  await page.goto("https://fixture.invalid/?classic=1");await page.addStyleTag({content:await readFile(path.join(root,"apps/web/app/globals.css"),"utf8")});await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
  for(const id of ids){await page.evaluate(id=>window.__screen(id),id);await page.locator(`[data-module-id][lang="${lang}"]`).waitFor();await page.waitForTimeout(60);assert.equal(await page.locator("h1").count(),1);assert.equal(await page.locator("[data-module-id]").count(),1);assertions++;
   const fonts=await page.locator("[data-module-id]").evaluate(main=>Array.from(main.querySelectorAll("a,button,input,select,textarea,label,span,p,small,dt,dd,th,td")).filter(element=>element.getClientRects().length&&getComputedStyle(element).visibility!=="hidden"&&element.textContent?.trim()||element instanceof HTMLInputElement).map(element=>({tag:element.tagName,size:getComputedStyle(element).fontSize,text:element.textContent?.slice(0,45)})).filter(row=>{const size=Number.parseFloat(row.size);return !Number.isFinite(size)||size<(["SMALL","LABEL","DT","TH","LEGEND","SPAN"].includes(row.tag)?12:14)}));assert.deepEqual(fonts,[],id+" readable controls and metadata");assert.ok(await page.locator("[data-module-id]").evaluate(main=>[...main.querySelectorAll("input:not([type=checkbox],[type=radio],[type=hidden]),textarea,select")].filter(el=>el.getClientRects().length>0).every(el=>Number.parseFloat(getComputedStyle(el).fontSize)>=16)),id+" readable form values");assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id+" no page overflow");assertions++;
   if(id==="M25-S03")assert.equal(await page.getByRole("heading",{name:lang==="fr"?"Réponse du conducteur à la répartition":"Driver dispatch response",exact:true}).count(),1);
   if(id==="M25-S04")assert.equal(await page.getByRole("heading",{name:lang==="fr"?"Chronologie de la course":"Trip timeline",exact:true}).count(),1);
   if(id==="M25-S05")assert.equal(await page.getByRole("heading",{name:lang==="fr"?"Exceptions de course":"Trip exceptions",exact:true}).count(),1);
   if(id==="M25-S03"&&lang==="en"){await page.locator('.ops-lang button[lang="fr"]').first().click();await page.getByRole("heading",{name:"Réponse du conducteur à la répartition",exact:true}).waitFor();await page.locator('.ops-lang button[lang="en"]').first().click();await page.getByRole("heading",{name:"Driver dispatch response",exact:true}).waitFor();assertions++;}
   if(["M25-S02","M27-S04"].includes(id)&&lang==="fr")await page.screenshot({path:path.join(artifacts,screenEvidenceName(id+"-fr-"+width+".png")),fullPage:true});
  }
  // A refused role gets one plain sentence and no refusal card (RefusalState shows nothing for a role); no record is offered.
  const roleRefused=()=>page.locator('p[role="alert"]').filter({hasText:lang==="fr"?"Votre rôle ne permet pas cette action.":"Your role does not allow this action."}).first().waitFor();
  denied=true;await page.evaluate(()=>window.__screen("M25-S02"));await roleRefused();assert.equal(await page.locator('#create-record-heading,#create-record-heading~form').count(),0,"no transport request without the permission");assertions++;
  await page.evaluate(()=>window.__screen("M27-S04"));await page.getByRole("heading",{name:lang==="fr"?"Accès indisponible":"Access not available",exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"AUTHORIZE_RELEASE",exact:true}).count(),0);assertions++;
  deniedCode="workforce_shift_inactive";
  await page.evaluate(()=>window.__screen("M25-S01"));
  const shiftTitle=lang==="fr"?"Aucune période de travail active pour cet espace":"No active shift for this workspace";
  await page.getByRole("heading",{name:shiftTitle,exact:true}).first().waitFor();
  if(process.env.M25_M27_SHIFT_REPRO==="1"){
   assert.equal(await page.locator('[data-refusal="shift"]').count(),1,"parent recognizes shift but independent board does not");
   assert.equal(await page.locator('p[role="alert"]').count()>0,true,"board still shows generic permission refusal");
   await page.evaluate(()=>window.__screen("M27-S04"));await page.getByRole("heading",{name:lang==="fr"?"Accès indisponible":"Access not available",exact:true}).waitFor();
   assert.equal(await page.locator('[data-refusal="shift"]').count(),0);assertions+=2;
  }else{
   await page.waitForFunction(()=>document.querySelectorAll('[data-refusal="shift"]').length===2);
   assert.equal(await page.locator('p[role="alert"]').count(),0,"no contradictory generic board denial");assertions++;
   await page.evaluate(()=>window.__screen("M27-S04"));await page.getByRole("heading",{name:shiftTitle,exact:true}).waitFor();
   assert.equal(await page.getByRole("heading",{name:lang==="fr"?"Accès indisponible":"Access not available",exact:true}).count(),0);
   assert.equal(await page.locator('p[role="alert"]').filter({hasText:'workforce shift inactive'}).count(),0);assertions++;
  }
  if(process.env.M25_M27_SHIFT_REPRO!=="1"){
   deniedCode="capability_denied";await page.evaluate(()=>window.__screen("M25-S01"));
   await roleRefused();assert.equal(await page.locator('[data-refusal="shift"]').count(),0);assertions++;
   deniedStatus=401;
   for(const id of ["M27-S04","M25-S01"]){await page.evaluate(id=>window.__screen(id),id);await page.locator('a[href="/login?workspace=operations"]').waitFor();assert.equal(await page.locator('[data-refusal="shift"]').count(),0);assertions++;}
   deniedStatus=403;networkFailure=true;
   await page.evaluate(()=>window.__screen("M27-S04"));await page.getByRole("heading",{name:lang==="fr"?"Accès indisponible":"Access not available",exact:true}).waitFor();assert.equal(await page.locator('[data-refusal="shift"]').count(),0);assertions++;
   await page.evaluate(()=>window.__screen("M25-S01"));await page.locator('[data-refusal="unreachable"]').waitFor();assert.equal(await page.locator('[data-refusal="shift"]').count(),0);assertions++;
  }
  denied=false;deniedCode="capability_denied";deniedStatus=403;networkFailure=false;
  sheets.verify();await context.close();
 }
 assert.equal(posts,0);assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"actual_React_StrictMode_M25_M27_existing_workstations",screenRenders:40,assertions,syntheticWrites:posts,artifactDirectory:artifacts,liveHospitalIntegration:false}));
}finally{await browser?.close();await rm(path.join(temporary,"bundle.js"),{force:true});}
