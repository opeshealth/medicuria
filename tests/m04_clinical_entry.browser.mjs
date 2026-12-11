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
const realSource=path.join(root,"apps/web/app/workforce/clinical/LongitudinalReadWorkspace.tsx");
const source=process.env.M04_LONGITUDINAL_SOURCE||realSource;
const react=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDom=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const P="11111111-1111-4111-8111-111111111111",P2="22222222-2222-4222-8222-222222222222";
const E="33333333-3333-4333-8333-333333333333",F="55555555-5555-4555-8555-555555555555";
const origin="https://clinical-entry.fixture";
const cases=[],errors=[],reads=[];
const defer=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const gates=new Set();
let browser,context,page,mode=200,wrongScope=false,wrongSummary=false,held=null,closing=false;
try{
 const copied=path.join(temporary,"LongitudinalReadWorkspace.tsx");
 const sourceBytes=await readFile(source);
 const sourceSHA256=createHash("sha256").update(sourceBytes).digest("hex");
 let component=sourceBytes.toString("utf8");
 component=component.replace(/(from\s+|import\s+)(["'])(\.[^"']+)\2/g,(_all,prefix,_quote,specifier)=>prefix+JSON.stringify(path.resolve(path.dirname(realSource),specifier)));
 await writeFile(copied,component);
 const loader=path.join(temporary,"typescript.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(react)});module.exports=function Link({children,onClick,...props}){return React.createElement('a',{...props,onClick:event=>{onClick?.(event);const normal=!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey;event.preventDefault();if(normal)window.__go(props.href);}},children);};`);
 await writeFile(entry,`import React,{act,useState} from 'react';import {createRoot} from 'react-dom/client';import {screenIdForHref} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs"))};import Workspace from ${JSON.stringify(copied)};import * as entry from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/clinical-workspace-entry.ts"))};window.__entry=entry;window.__flush=()=>act(async()=>{});const realFetch=window.fetch.bind(window);window.fetch=async(...args)=>{const response=await realFetch(...args);if(window.__holdBody&&String(args[0]).endsWith('/summary')){const json=response.json.bind(response);response.json=async()=>{window.__bodyPending=true;await new Promise(resolve=>{window.__releaseBody=resolve;});return json();};}return response;};document.addEventListener('click',event=>{if(window.__cancel&&event.target.closest?.('.syn-long-entry-action')){event.preventDefault();event.stopPropagation();}},true);function Fixture(){const [screen,setScreen]=useState('M04-S02'),[epoch,setEpoch]=useState(0),[locked,setLocked]=useState(false);window.__go=href=>{const id=screenIdForHref(href);if(!id)throw Error('Unknown fixture task');history.pushState({},'',href);setScreen(id);};window.__remount=()=>setEpoch(value=>value+1);window.__lock=setLocked;return <Workspace key={screen+epoch} screenId={screen} contextLocked={locked}/>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react,"react-dom":reactDom,"next/link$":link}},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
 const stylesheet=(await readFile(path.join(root,"apps/web/app/globals.css"),"utf8"))+"\n"+await readFile(path.join(root,"apps/web/app/workforce/clinical/longitudinal-read.css"),"utf8");
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 context=await browser.newContext();page=await context.newPage();page.setDefaultTimeout(6000);page.on("pageerror",error=>errors.push(error.name));
 const stylesheets=await trackedStylesheets(root,page);
 await page.route(origin+"/**",async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><div id="root"></div>'});return;}
  if(await stylesheets.serve(route,url))return;
  if(url.pathname.endsWith("/page")){await route.fulfill({json:{items:[P,P2].map(patientId=>({patientId,identityStatus:"VERIFIED"}))}});return;}
  if(url.pathname.includes("/registry/proxy/read/")){await route.fulfill({json:{legalName:"SYNTHETIC ONLY",dateOfBirth:null}});return;}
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
 const action=()=>page.getByRole("link",{name:"Open clinical workspace",exact:true});
 async function reset(){mode=200;wrongScope=false;wrongSummary=false;held=null;await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-a",url:origin,secure:true,sameSite:"Strict"}]);await page.goto(origin);await page.addStyleTag({content:stylesheet});await page.addScriptTag({content:bundle});await page.locator('main[data-real-screen-id="M04-S02"]').waitFor();}
 async function selectEncounter(){await page.locator('#lr-patient').selectOption(P);await page.locator(`#lr-encounter option[value="${E}"]`).waitFor({state:"attached"});await page.locator('#lr-encounter').selectOption(E);}
 async function loadM04(){await reset();await selectEncounter();await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await page.locator('[data-clinical-status="ready"]').waitFor();await action().waitFor();}
 async function noHint(){assert.equal(await page.evaluate(()=>window.__entry.takeClinicalWorkspaceEntry()),null);}
 function hold(){const gate={...defer(),done:defer()};gates.add(gate);held=gate;return gate;}
 async function release(gate){held=null;gate.resolve();await gate.done.promise;await page.evaluate(()=>window.__flush());}

 await reset();assert.equal(await action().count(),0);await selectEncounter();await page.getByRole('button',{name:'Load authorized record',exact:true}).click();await page.locator('[data-clinical-status="ready"]').waitFor();await action().waitFor();assert.equal(await action().getAttribute('href'),'/workforce/clinical-notes/clinical-workspace');cases.push('M04 action exists only after a matched authorized summary');
 const before=reads.length;await action().click();await page.locator('main[data-real-screen-id="M05-S01"]').waitFor();await page.locator('[data-clinical-status="ready"]').waitFor();assert.ok(reads.length>before,'M05 must independently reread the summary');assert.equal(await page.locator('#lr-patient').inputValue(),P);assert.equal(await page.locator('#lr-encounter').inputValue(),E);assert.equal(await page.getByRole('link',{name:'Start clinical note',exact:true}).count(),1);assert.deepEqual(await page.evaluate(()=>[sessionStorage.getItem('medicuria.m05.taskContext'),sessionStorage.getItem('medicuria.m05.startNote')]),[null,null]);await noHint();cases.push('ordinary entry preserves scope through StrictMode and independently reauthorizes');
 await page.evaluate(()=>window.__remount());await page.waitForFunction(()=>document.querySelector('#lr-patient')?.value==='');assert.equal(await page.locator('#lr-encounter').inputValue(),'');cases.push('consumed entry cannot seed a later remount');

 await loadM04();for(const modifier of ['ctrlKey','metaKey','shiftKey','altKey']){await action().evaluate((element,modifier)=>element.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,button:0,[modifier]:true})),modifier);await noHint();}assert.equal(new URL(page.url()).pathname,'/');cases.push('modified clicks do not mutate the handoff');
 await page.evaluate(()=>{window.__cancel=true;});await action().click();await noHint();assert.equal(await page.locator('main[data-real-screen-id="M04-S02"]').count(),1);cases.push('cancelled navigation cannot send context');

 for(const status of [401,403,404]){await reset();mode=status;await selectEncounter();await page.getByRole('button',{name:'Load authorized record',exact:true}).click();await page.locator(`[data-clinical-status="${status===401?'login':'denied'}"]`).waitFor();assert.equal(await action().count(),0);await noHint();cases.push(`M04 ${status} refusal never offers or sends entry`);}
 await reset();wrongScope=true;await selectEncounter();await page.getByRole('button',{name:'Load authorized record',exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();assert.equal(await action().count(),0);await noHint();cases.push('wrong-patient summary cannot create entry');
 await reset();wrongSummary=true;await selectEncounter();await page.getByRole('button',{name:'Load authorized record',exact:true}).click();await page.locator('[data-clinical-status="ready"]').waitFor();assert.equal(await action().count(),0);await noHint();cases.push('mismatched nested summary cannot create entry');
 await loadM04();wrongSummary=true;await action().click();await page.locator('main[data-real-screen-id="M05-S01"] [data-clinical-status="unavailable"]').waitFor();assert.equal(await page.locator('#lr-patient').inputValue(),'');cases.push('receiver rejects a mismatched nested encounter summary');


 await loadM04();await page.evaluate(()=>window.__lock(true));await action().waitFor({state:'detached'});await page.evaluate(()=>window.dispatchEvent(new CustomEvent('medicuria:navigation-intent',{detail:'/workforce/clinical-notes/clinical-workspace'})));await noHint();await page.evaluate(()=>window.__lock(false));await action().waitFor();cases.push('pending commands cannot hand off through the existing shell');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('medicuria:navigation-intent',{detail:'/workforce/clinical-notes/clinical-workspace'})));assert.deepEqual(await page.evaluate(()=>window.__entry.takeClinicalWorkspaceEntry()),{patient:P,encounter:E});for(const destination of ['/workforce/clinical-notes/clinical-workspace?patient=invalid','https://foreign.fixture/workforce/clinical-notes/clinical-workspace','/workforce/observations/observation-capture']){await page.evaluate(()=>window.dispatchEvent(new CustomEvent('medicuria:navigation-intent',{detail:'/workforce/clinical-notes/clinical-workspace'})));await page.evaluate(destination=>window.dispatchEvent(new CustomEvent('medicuria:navigation-intent',{detail:destination})),destination);await noHint();}cases.push('existing shell intent is destination and origin bound');

 for(const status of [401,403,404]){await loadM04();mode=status;await action().click();await page.locator('main[data-real-screen-id="M05-S01"]').waitFor();await page.locator(`[data-clinical-status="${status===401?'login':'denied'}"]`).waitFor();assert.equal(await page.locator('#lr-patient').inputValue(),'');assert.equal(await page.locator('#lr-encounter').inputValue(),'');await page.evaluate(()=>window.__remount());await page.locator('[data-clinical-status="idle"]').waitFor();assert.equal(await page.locator('#lr-patient').inputValue(),'');cases.push(`M05 ${status} reauthorization refusal scrubs and cannot reseed`);}
 await loadM04();await page.evaluate(({patient,encounter})=>sessionStorage.setItem('medicuria.m05.taskContext',JSON.stringify({patient,encounter,at:Date.now()})),{patient:P2,encounter:E});await context.addCookies([{name:'__Host-synq_ops_csrf',value:'synthetic-session-b',url:origin,secure:true,sameSite:'Strict'}]);await action().click();await page.locator('main[data-real-screen-id="M05-S01"]').waitFor();assert.equal(await page.locator('#lr-patient').inputValue(),'');cases.push('changed session before navigation cannot carry a prior actor or older legacy scope');
 await loadM04();const gate=hold();await action().click();await page.locator('main[data-real-screen-id="M05-S01"] [data-clinical-status="loading"]').waitFor();await context.addCookies([{name:'__Host-synq_ops_csrf',value:'synthetic-session-b',url:origin,secure:true,sameSite:'Strict'}]);await release(gate);await page.waitForFunction(()=>document.querySelector('#lr-patient')?.value==='');assert.equal(await page.locator('[data-clinical-status="ready"]').count(),0);cases.push('session change during independent read discards the pending scope');
 await loadM04();await page.evaluate(()=>{window.__holdBody=true;});await action().click();await page.waitForFunction(()=>window.__bodyPending===true);await context.addCookies([{name:'__Host-synq_ops_csrf',value:'synthetic-session-b',url:origin,secure:true,sameSite:'Strict'}]);await page.evaluate(()=>window.__releaseBody());await page.waitForFunction(()=>document.querySelector('#lr-patient')?.value==='');assert.equal(await page.locator('[data-clinical-status="ready"]').count(),0);cases.push('session change during response-body parsing cannot disclose prior scope');


 await loadM04();await page.getByRole('button',{name:'FR',exact:true}).click();await page.getByRole('link',{name:'Ouvrir l’espace clinique',exact:true}).waitFor();await page.setViewportSize({width:320,height:900});const measured=await page.getByRole('link',{name:'Ouvrir l’espace clinique',exact:true}).evaluate(element=>({font:getComputedStyle(element).fontSize,width:element.getBoundingClientRect().width,overflow:document.documentElement.scrollWidth>innerWidth+2}));assert.equal(measured.font,'16px');assert.equal(measured.overflow,false);assert.ok(measured.width<=320);cases.push('French action remains readable at 320px');
 stylesheets.verify(); assert.deepEqual(errors,[]);cases.push('no browser runtime errors');
 console.log(JSON.stringify({assertionGroups:cases.length,cases,browser:browser.version(),sourceSHA256,strictMode:true,controlledSyntheticResponses:true,clinicalWrites:0,liveClinicalAcceptance:false}));
}finally{closing=true;for(const gate of gates)gate.resolve();await browser?.close();await rm(temporary,{recursive:true,force:true});}
