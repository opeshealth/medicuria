/* The one-use hand-over of a patient and visit into the consultation workspace (EncounterOverview), as the queue sends it. */
/* Controlled synthetic HTTPS responses; real React/TypeScript, no live hospital authority. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {trackedStylesheets} from "./tracked_stylesheets.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m04-clinical-entry-"));
const realSource=path.join(root,"apps/web/components/encounters/EncounterOverview.tsx");
const source=realSource;
const react=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDom=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const P="11111111-1111-4111-8111-111111111111",P2="22222222-2222-4222-8222-222222222222";
/** The hospital patient numbers the registry gives with a patient; the pages show these, never a piece of the internal reference. */
const NUMBERS={[P]:"SPH-0000001",[P2]:"SPH-0000002"};
const E="33333333-3333-4333-8333-333333333333",F="55555555-5555-4555-8555-555555555555";
const origin="https://clinical-entry.fixture";
const cases=[],errors=[],reads=[];
const defer=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const gates=new Set();
let browser,context,page,mode=200,wrongScope=false,wrongSummary=false,held=null,closing=false;
try{
 const sourceBytes=await readFile(source);
 const sourceSHA256=createHash("sha256").update(sourceBytes).digest("hex");
 const loader=path.join(temporary,"typescript.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(navigation,'const router={push(href){window.__go(href);},replace(){},refresh(){},back(){},forward(){},prefetch(){}};exports.useRouter=()=>router;exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);');
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(react)});module.exports=function Link({children,onClick,...props}){return React.createElement('a',{...props,onClick:event=>{onClick?.(event);const normal=!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey;event.preventDefault();if(normal)window.__go(props.href);}},children);};`);
 await writeFile(entry,`import React,{act,useState} from 'react';import {createRoot} from 'react-dom/client';import {screenIdForHref} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs"))};import {EncounterOverview} from ${JSON.stringify(source)};import {CurrentStaff} from ${JSON.stringify(path.join(root,"apps/web/components/app-shell/CurrentStaff.tsx"))};import * as entry from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/clinical-workspace-entry.ts"))};window.__entry=entry;window.__flush=()=>act(async()=>{});const realFetch=window.fetch.bind(window);window.fetch=async(...args)=>{const response=await realFetch(...args);if(window.__holdBody&&String(args[0]).endsWith('/summary')){const json=response.json.bind(response);response.json=async()=>{window.__bodyPending=true;await new Promise(resolve=>{window.__releaseBody=resolve;});return json();};}return response;};function Fixture(){const [screen,setScreen]=useState('M05-S01'),[epoch,setEpoch]=useState(0);window.__go=href=>{const id=screenIdForHref(href);if(!id)throw Error('Unknown fixture task');history.pushState({},'',href);setScreen(id);};window.__remount=()=>setEpoch(value=>value+1);return <CurrentStaff.Provider value="staff-a"><EncounterOverview key={screen+epoch} screen={screen}/></CurrentStaff.Provider>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react,"react-dom":reactDom,"next/link$":link,"next/navigation$":navigation}},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
 const stylesheet=(await readFile(path.join(root,"apps/web/app/globals.css"),"utf8"))+"\n"+await readFile(path.join(root,"apps/web/app/workforce/clinical/longitudinal-read.css"),"utf8");
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 context=await browser.newContext();page=await context.newPage();page.setDefaultTimeout(6000);page.on("pageerror",error=>errors.push(error.name));
 const stylesheets=await trackedStylesheets(root,page);
 await page.route(origin+"/**",async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><script>window.process={env:{}}</script><div id="root"></div>'});return;}
  if(await stylesheets.serve(route,url))return;
  if(url.pathname==="/api/operations/auth/screen-lock"){await route.fulfill({json:{state:"active",person:route.request().headers()["x-synq-ops-csrf"]==="synthetic-session-b"?"staff-b":"staff-a",tag:"t",expiresIn:900}});return;}
  if(url.pathname.endsWith("/page")){await route.fulfill({json:{items:[P,P2].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:"VERIFIED"}))}});return;}
  if(url.pathname.includes("/registry/proxy/read/")){const patientId=url.pathname.split("/").pop();await route.fulfill({json:{patientId,patientNumber:NUMBERS[patientId],legalName:"SYNTHETIC ONLY",dateOfBirth:null}});return;}
  if(url.pathname.includes("encounter-worklist-patient")){const patientId=url.pathname.split("/").pop();await route.fulfill({json:{items:[{patientId,encounterId:E,stage:"ACTIVE",revision:1,startedAt:null,updatedAt:"2026-11-29T00:00:00Z"}]}});return;}
  const match=url.pathname.match(/\/longitudinal\/([^/]+)\/([^/]+)\/summary$/);
  if(match){
   const gate=held,status=mode,invalid=wrongScope,invalidSummary=wrongSummary;
   reads.push({patient:match[1],encounter:match[2]});
   if(gate)await gate.promise;
   try{if(!closing)await route.fulfill({status,json:status===200?{resource:"summary",patientId:invalid?P2:match[1],encounterId:match[2],facilityId:F,data:{encounterId:invalidSummary?P2:match[2],revision:1,stage:"ACTIVE",onLeave:false,notes:0,observations:0,auditHead:"synthetic"}}:{code:"synthetic_denial"}});}catch(error){if(!gate&&!closing)throw error;}finally{gate?.done.resolve();}
   return;
  }
  await route.fulfill({status:404,json:{code:"fixture_route_not_found"}});
 });
 const status=name=>page.locator(`[data-visit-status="${name}"]`).waitFor({state:"attached"});
 const session=value=>context.addCookies([{name:"__Host-synq_ops_csrf",value,url:origin,secure:true,sameSite:"Strict"}]);
 async function reset(){mode=200;wrongScope=false;held=null;await session("synthetic-session-a");await page.goto(origin);await page.addStyleTag({content:stylesheet});await page.addScriptTag({content:bundle});await page.locator("#cw-patient").waitFor();}
 /** What the queue does: hands the visit over in memory, then follows the link to the chart. */
 const enter=()=>page.evaluate(({patient,encounter})=>{window.__sent=window.__entry.handoffClinicalWorkspace({patient,encounter},window.__entry.clinicalWorkspaceSessionBoundary());window.__go("/workforce/clinical-notes/clinical-workspace");window.__remount();},{patient:P,encounter:E});
 const noHint=async()=>assert.equal(await page.evaluate(()=>window.__entry.takeClinicalWorkspaceEntry()),null);
 const chart=()=>page.locator('[data-consult-view]');
 /** Nothing of the visit is left: no banner, no chart, an empty patient choice. */
 async function empty(){await page.waitForFunction(()=>document.querySelector("#cw-patient")?.value==="");assert.equal(await page.locator('[data-patient-context="cw"]').count(),0);assert.equal(await chart().count(),0);assert.equal(await page.locator('[data-visit-status="ready"]').count(),0);}
 function hold(){const gate={...defer(),done:defer()};gates.add(gate);held=gate;return gate;}
 async function release(gate){held=null;gate.resolve();await gate.done.promise;await page.evaluate(()=>window.__flush());}

 await reset();await empty();cases.push("opened with nothing handed over, the chart asks for a patient");
 const before=reads.length;await enter();await status("ready");await chart().waitFor();assert.equal(await page.evaluate(()=>window.__sent),true);assert.ok(reads.length>before,"the chart must read the summary itself");assert.ok(reads.slice(before).every(x=>x.patient===P&&x.encounter===E));await page.getByText(NUMBERS[P]).first().waitFor();assert.equal(page.url().includes(P)||page.url().includes(E),false);assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage})).then(x=>x.includes(P)||x.includes(E)),false);await noHint();cases.push("entry keeps the visit through StrictMode, is read again, and stays out of the address and browser storage");
 await page.evaluate(()=>window.__remount());await empty();cases.push("consumed entry cannot seed a later remount");

 for(const refused of [401,403,404]){await reset();mode=refused;await enter();await status(refused===401?"login":"denied");assert.equal(await chart().count(),0);await noHint();await page.evaluate(()=>window.__remount());await empty();cases.push(`${refused} refusal shows no chart and cannot reseed`);}
 await reset();wrongScope=true;await enter();await status("unavailable");assert.equal(await chart().count(),0);cases.push("a summary of another patient opens no chart");
 await reset();wrongSummary=true;await enter();await status("unavailable");assert.equal(await chart().count(),0);wrongSummary=false;cases.push("a summary whose content is of another visit opens no chart");

 await reset();await page.evaluate(({patient,encounter})=>{window.__entry.handoffClinicalWorkspace({patient,encounter},window.__entry.clinicalWorkspaceSessionBoundary());},{patient:P,encounter:E});await session("synthetic-session-b");const unread=reads.length;await page.evaluate(()=>window.__remount());await empty();assert.equal(reads.length,unread);cases.push("a hand-over of the person signed in before is refused and nothing is read");
 await reset();const gate=hold();await enter();await status("loading");await session("synthetic-session-b");await release(gate);await empty();cases.push("another person signing in during the read discards the visit");
 await reset();await page.evaluate(()=>{window.__holdBody=true;});await enter();await page.waitForFunction(()=>window.__bodyPending===true);await session("synthetic-session-b");await page.evaluate(()=>{window.__holdBody=false;window.__releaseBody();});await empty();cases.push("another person signing in while the reply is read cannot see the visit");

 stylesheets.verify(); assert.deepEqual(errors,[]);cases.push('no browser runtime errors');
 console.log(JSON.stringify({assertionGroups:cases.length,cases,browser:browser.version(),sourceSHA256,strictMode:true,controlledSyntheticResponses:true,clinicalWrites:0,liveClinicalAcceptance:false}));
}finally{closing=true;for(const gate of gates)gate.resolve();await browser?.close();await rm(temporary,{recursive:true,force:true});}
