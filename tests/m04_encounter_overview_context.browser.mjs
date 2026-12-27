/* Real React editor in Chrome with explicitly synthetic same-origin API fixtures.
 * This verifies client persistence/error/race behavior, not live hospital integration. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:http";
import {once} from "node:events";
import {createHash} from "node:crypto";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m04-workflow-"));
const source=path.join(root,"apps/web/components/encounters/EncounterOverview.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");




let server,browser,assertions=0;const pass=()=>assertions++;
const P='11111111-1111-4111-8111-111111111111',P2='22222222-2222-4222-8222-222222222222',E='33333333-3333-4333-8333-333333333333',E2='44444444-4444-4444-8444-444444444444';
/** The hospital patient numbers the registry gives with a patient; the pages show these, never a piece of the internal reference. */
const NUMBERS={[P]:'SPH-0000001',[P2]:'SPH-0000002'};
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let fixture={revision:1,commands:[],hold:null,status:0,deniedRead:false,wrongScope:false,reads:[]};
const reply=(res,status,value)=>{if(res.destroyed)return;res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,'loader.cjs'),css=path.join(temporary,'css.cjs'),link=path.join(temporary,'link.cjs'),navigation=path.join(temporary,'navigation.cjs'),entry=path.join(temporary,'entry.tsx');
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(source){const names=[...source.matchAll(/\\.([A-Za-z_][\\w-]*)/g)].map(m=>m[1]);return "module.exports="+JSON.stringify(Object.fromEntries(names.map(n=>[n,n])))+";";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,onClick,...props}){return React.createElement('a',{...props,onClick:e=>{onClick?.(e);if(!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();window.__go(props.href);}}},children);};`);
 const worklist=path.join(root,'apps/web/components/encounters/EncounterWorklist.tsx');const taskLinks=path.join(root,'apps/web/components/notes/M05TaskLinks.tsx'),taskContext=path.join(root,'apps/web/lib/clinical-notes-and-diagnoses/task-context.ts');
 await writeFile(navigation,'const router={push(href){window.__go(href);},replace(){},refresh(){},back(){},forward(){},prefetch(){}};exports.useRouter=()=>router;exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);');
 await writeFile(entry,`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {screenIdForHref} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs"))};import {EncounterOverview} from ${JSON.stringify(source)};import {EncounterWorklist} from ${JSON.stringify(worklist)};import {M05TaskLinks} from ${JSON.stringify(taskLinks)};import {takeContext,handOff} from ${JSON.stringify(taskContext)};import {observationSessionBoundary} from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/observation-handoff.ts"))};window.__takeClinicalContext=takeContext;window.__seedClinicalContext=value=>handOff(value,observationSessionBoundary());window.__intent=href=>window.dispatchEvent(new CustomEvent('medicuria:navigation-intent',{detail:href}));function Fixture(){const [taskCtx,setTaskCtx]=useState(null),[screen,setScreen]=useState('M04-S01');window.__setTaskContext=setTaskCtx;window.__go=href=>{const id=screenIdForHref(href);if(!id)throw Error('Unknown fixture task');history.pushState({},'',href);setScreen(id);};return <>{screen==='M04-S01'?<EncounterWorklist/>:screen==='blank'?null:<EncounterOverview key={screen} screen={screen}/>}{taskCtx?<M05TaskLinks from='M05-S02' targets={['M05-S03']} ctx={taskCtx} lang='en'/>:null}</>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry,output:{path:temporary,filename:'bundle.js'},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react:reactRoot,'react-dom':reactDomRoot,'next/link$':link,'next/navigation$':navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/'||url.pathname.startsWith('/workforce/')){res.setHeader('content-type','text/html');res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M04 fixture</title><link rel="stylesheet" href="/style.css"></head><body style="margin:0"><script>window.process={env:{}}</script><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
 if(url.pathname==='/bundle.js'){res.setHeader('content-type','application/javascript');res.end(await readFile(path.join(temporary,'bundle.js')));return;}
 if(url.pathname==='/style.css'){res.setHeader('content-type','text/css');res.end(await readFile(path.join(root,'apps/web/app/workforce/referrals/referrals.module.css'))+'\n'+await readFile(path.join(root,'apps/web/components/encounters/encounter-workspace.module.css'))+'\n'+await readFile(path.join(root,'apps/web/app/workforce/clinical/longitudinal-read.css')));return;}
 if(url.pathname==='/api/registry/proxy/page'){reply(res,200,{items:[P,P2].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:'VERIFIED'}))});return;}
 if(url.pathname.startsWith('/api/registry/proxy/read/')){const patientId=url.pathname.split('/').pop();reply(res,200,{patientId,patientNumber:NUMBERS[patientId],legalName:'SYNTHETIC PATIENT',dateOfBirth:null});return;}
 const items=[E,E2].map(id=>({patientId:P,encounterId:id,stage:'PLANNED',revision:fixture.revision,startedAt:null,updatedAt:'2026-11-28T00:00:00Z'}));
 if(url.pathname.startsWith('/api/beds/proxy/encounter-worklist')){reply(res,200,{items,nextAfter:null});return;}
 if(url.pathname==='/api/beds/proxy/occupancy'){reply(res,200,{wards:[]});return;}
 if(url.pathname==='/api/beds/proxy/departments'){reply(res,200,{items:[]});return;}
 if(url.pathname.startsWith('/api/beds/proxy/')){reply(res,200,{items:[]});return;}
 const match=url.pathname.match(/^\/api\/clinical\/longitudinal\/([^/]+)\/([^/]+)\/(summary|encounter-commands|adt-commands)$/);
 if(match){const patient=match[1],encounter=match[2];if(match[3]==='summary'){fixture.reads.push({patient,encounter});if(fixture.deniedRead){fixture.deniedRead=false;reply(res,403,{error:'synthetic_denied'});return;}const wrong=fixture.wrongScope;fixture.wrongScope=false;reply(res,200,{resource:'summary',patientId:wrong?P2:patient,encounterId:encounter,facilityId:P,data:{encounterId:encounter,revision:fixture.revision,stage:'PLANNED',onLeave:false,notes:0,observations:0,auditHead:'a'.repeat(64)}});return;}
 let raw='';for await(const chunk of req)raw+=chunk;const command=JSON.parse(raw);fixture.commands.push({patient,encounter,...command});if(fixture.hold)await fixture.hold.promise;
 if(fixture.status){const status=fixture.status;fixture.status=0;reply(res,status,{error:'synthetic_failure'});return;}
 fixture.revision++;reply(res,200,{revision:fixture.revision});return;}
 reply(res,404,{error:'synthetic_fixture_unavailable'});
 }catch{reply(res,500,{error:'synthetic_fixture_error'});}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const transport=`http://127.0.0.1:${server.address().port}`,origin='https://encounter-overview.fixture';
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',e=>console.error('M04_FIXTURE_CLIENT_ERROR',e.message));
 const seen=(name,value)=>page.locator(`[data-${name}-status="${value}"]`).waitFor({state:'attached'}),button=name=>page.getByRole('button',{name,exact:true});
 /** The chart and, for a planned visit, its state panel. */
 const ready=async()=>{await seen('visit','ready');await seen('encounter','ready');};
 const banner=()=>page.locator('[data-patient-context="cw"]');
 const shows=async(patient,encounter)=>{await banner().getByText(NUMBERS[patient]).first().waitFor();const words=(await banner().innerText()).toLowerCase();return words.includes(encounter.slice(0,8));};
 const pickPatient=async patient=>{await page.locator(`#cw-patient option[value="${patient}"]`).waitFor({state:'attached'});await page.locator('#cw-patient').selectOption(patient);};
 const pickVisit=async encounter=>{await page.locator(`#cw-encounter option[value="${encounter}"]`).waitFor({state:'attached'});await page.locator('#cw-encounter').selectOption(encounter);};
 const chosen=async(patient,encounter)=>{await button('Change patient').click();await pickPatient(patient);await pickVisit(encounter);};
 const reads=encounter=>fixture.reads.filter(x=>x.encounter===encounter).length;
 await context.route(origin+"/**",async route=>{const url=new URL(route.request().url());const response=await route.fetch({url:transport+url.pathname+url.search});await route.fulfill({response});});
 await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-a",url:origin,secure:true,sameSite:"Strict"}]);
 await page.goto(origin);assert.ok(await page.evaluate(()=>document.cookie.includes("__Host-synq_ops_csrf=")));await page.locator('a.button-open').first().click();await ready();assert.equal(await shows(P,E),true);assert.equal(await page.locator('#es-patient').count(),0);assert.equal(await page.locator('#es-encounter').count(),0);assert.equal(fixture.reads.filter(x=>x.patient===P&&x.encounter===E).length>=2,true);assert.equal(page.url().includes(P)||page.url().includes(E),false);pass();
 // Leaving the visit takes its state and its actions off the page; the next visit is read by the chart and by the state panel.
 await button('Change patient').click();await pickPatient(P);await page.locator('#cw-encounter').waitFor();assert.equal(await button('Record arrival').count(),0);assert.equal(await page.locator('[data-encounter-stage]').count(),0);const unread=reads(E2);await pickVisit(E2);await ready();assert.equal(await shows(P,E2),true);assert.equal(reads(E2)-unread>=2,true);pass();
 fixture.hold=defer();
 await page.evaluate(()=>{
  window.__firstSavingSelection=new Promise(resolve=>{
   const observer=new MutationObserver(()=>{
    if(!document.querySelector('[data-encounter-status="saving"]'))return;
    observer.disconnect();
    resolve([...document.querySelectorAll('[data-patient-context="cw"] button')].map(x=>x.matches(':disabled')));
   });
   observer.observe(document.body,{attributes:true,childList:true,subtree:true});
  });
 });
 await button('Record arrival').click();await seen('encounter','saving');
 const locked=await page.evaluate(()=>window.__firstSavingSelection);
 assert.ok(locked.length>0&&locked.every(Boolean),"the first visible saving state must already lock the patient and the visit");
 assert.equal(await button('Change patient').isDisabled(),true);
 fixture.hold.resolve();fixture.hold=null;
 await seen('encounter','done');await seen('visit','ready');
 assert.equal(fixture.commands.at(-1).encounter,E2);assert.equal(fixture.commands.at(-1).expectedRevision,1);assert.equal(await button('Change patient').isDisabled(),false);pass();
 await button('Change patient').click();await pickPatient(P2);assert.equal(await button('Record arrival').count(),0);assert.equal(await page.locator('[data-encounter-stage]').count(),0);assert.equal(await page.locator('[data-visit-status="ready"]').count(),0);pass();
 await button('Change patient').click();await pickPatient(P);await page.locator('#cw-encounter').waitFor();fixture.wrongScope=true;await pickVisit(E);await seen('visit','unavailable');assert.equal(await button('Record arrival').count(),0);assert.equal(await page.locator('[data-steps="5"]').count(),0);pass();
 await button('Try again').click();await ready();fixture.status=503;await button('Record arrival').click();await seen('encounter','unavailable');const key=fixture.commands.at(-1).commandId,sent=fixture.commands.length;await button('Record arrival').click();await seen('encounter','done');assert.equal(fixture.commands.length,sent+1);assert.equal(fixture.commands.at(-1).commandId,key);pass();
 await button('Change patient').click();await page.locator('#cw-patient').waitFor();assert.equal(await page.locator('#cw-patient').inputValue(),'');assert.equal(await banner().count(),0);assert.equal(await page.locator('[data-encounter-stage]').count(),0);pass();
 // The chart takes the visit over from the previous screen once, and passes it on only to the note and diagnosis screens of this site.
 const chartRoute='/workforce/clinical-notes/clinical-workspace',diagnoses='/workforce/clinical-notes/diagnosis-and-problem-list',taken=()=>page.evaluate(()=>window.__takeClinicalContext());
 await page.evaluate(({context,route})=>{window.__seedClinicalContext(context);window.__go(route);},{context:{patient:P,encounter:E},route:chartRoute});await seen('visit','ready');await button('Full record').click();await page.getByText(NUMBERS[P]).first().waitFor();assert.equal(await taken(),null);assert.equal((await page.locator('#root').innerText()).includes('M05-S01'),false);pass();
 await page.evaluate(href=>window.__intent(href),diagnoses);assert.deepEqual(await taken(),{patient:P,encounter:E});pass();
 for(const target of ['https://untrusted.invalid/workforce/clinical-notes/note-editor','/workforce/observations/observation-capture','/workforce/clinical-notes/note-editor?patient=bad']){await page.evaluate(href=>window.__intent(href),target);assert.equal(await taken(),null,target);}pass();
 await button('Change patient').click();await page.locator('#cw-patient').waitFor();await page.evaluate(href=>window.__intent(href),diagnoses);assert.equal(await taken(),null);pass();
 await page.evaluate(route=>window.__go(route),'/workforce/admissions/encounter-worklist');await page.locator('a.button-open').first().waitFor();
 const note={patient:P,encounter:E,note:'55555555-5555-4555-8555-555555555555'};
 await page.evaluate(value=>window.__setTaskContext(value),note);await page.locator('[data-m05-task-links]').waitFor();await page.evaluate(href=>window.__intent(href),diagnoses);assert.deepEqual(await taken(),note);await page.evaluate(()=>window.__setTaskContext(null));await page.locator('[data-m05-task-links]').waitFor({state:'detached'});await page.evaluate(href=>window.__intent(href),diagnoses);assert.equal(await taken(),null);pass();
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes(P),false);pass();
 console.log(JSON.stringify({scope:'synthetic_api_fixture_real_react_chrome',assertions,sourceSHA256:createHash('sha256').update(await readFile(source)).digest('hex'),liveHospitalIntegration:false}));await page.unrouteAll({behavior:'ignoreErrors'});await context.unrouteAll({behavior:'ignoreErrors'});await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
