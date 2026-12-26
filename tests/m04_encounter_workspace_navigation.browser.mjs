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
const source=path.join(root,"apps/web/components/encounters/EncounterCommands.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");




let server,browser,assertions=0;const pass=()=>assertions++;
const P='11111111-1111-4111-8111-111111111111',P2='22222222-2222-4222-8222-222222222222',E='33333333-3333-4333-8333-333333333333',E2='44444444-4444-4444-8444-444444444444';
/** The hospital patient numbers the registry gives with a patient; the pages show these, never a piece of the internal reference. */
const NUMBERS={[P]:'SPH-0000001',[P2]:'SPH-0000002'};
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let fixture={revision:1,commands:[],hold:null,status:0,deniedRead:false,wrongScope:false};
const reply=(res,status,value)=>{if(res.destroyed)return;res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,'loader.cjs'),css=path.join(temporary,'css.cjs'),link=path.join(temporary,'link.cjs'),entry=path.join(temporary,'entry.tsx');
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(source){const names=[...source.matchAll(/\\.([A-Za-z_][\\w-]*)/g)].map(m=>m[1]);return "module.exports="+JSON.stringify(Object.fromEntries(names.map(n=>[n,n])))+";";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,onClick,...props}){return React.createElement('a',{...props,onClick:e=>{onClick?.(e);if(!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();window.__go(props.href);}}},children);};`);
 const worklist=path.join(root,'apps/web/components/encounters/EncounterWorklist.tsx');
 await writeFile(entry,`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {screenIdForHref} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs"))};import {EncounterStatePanel,AdmissionWorkbench} from ${JSON.stringify(source)};import {EncounterWorklist} from ${JSON.stringify(worklist)};function Fixture(){const [screen,setScreen]=useState('M04-S01');window.__go=href=>{const id=screenIdForHref(href);if(!id)throw Error('Unknown fixture task');history.pushState({},'',href);setScreen(id);};return screen==='M04-S01'?<EncounterWorklist/>:screen==='M04-S03'?<AdmissionWorkbench/>:<main lang='en'><EncounterStatePanel/></main>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry,output:{path:temporary,filename:'bundle.js'},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react:reactRoot,'react-dom':reactDomRoot,'next/link$':link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/'||url.pathname.startsWith('/workforce/')){res.setHeader('content-type','text/html');res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M04 fixture</title><link rel="stylesheet" href="/style.css"></head><body style="margin:0"><script>window.process={env:{}}</script><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
 if(url.pathname==='/bundle.js'){res.setHeader('content-type','application/javascript');res.end(await readFile(path.join(temporary,'bundle.js')));return;}
 if(url.pathname==='/style.css'){res.setHeader('content-type','text/css');res.end(await readFile(path.join(root,'apps/web/app/workforce/referrals/referrals.module.css'))+'\n'+await readFile(path.join(root,'apps/web/components/encounters/encounter-workspace.module.css')));return;}
 if(url.pathname==='/api/registry/proxy/page'){reply(res,200,{items:[P,P2].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:'VERIFIED'}))});return;}
 if(url.pathname.startsWith('/api/registry/proxy/read/')){const patientId=url.pathname.split('/').pop();reply(res,200,{patientId,patientNumber:NUMBERS[patientId],legalName:'SYNTHETIC PATIENT',dateOfBirth:null});return;}
 const items=[E,E2].map(id=>({patientId:P,encounterId:id,stage:'PLANNED',revision:fixture.revision,startedAt:null,updatedAt:'2026-11-28T00:00:00Z'}));
 if(url.pathname.startsWith('/api/beds/proxy/encounter-worklist')){reply(res,200,{items,nextAfter:null});return;}
 if(url.pathname==='/api/beds/proxy/occupancy'){reply(res,200,{wards:[]});return;}
 if(url.pathname==='/api/beds/proxy/departments'){reply(res,200,{items:[]});return;}
 if(url.pathname.startsWith('/api/beds/proxy/')){reply(res,200,{items:[]});return;}
 const match=url.pathname.match(/^\/api\/clinical\/longitudinal\/([^/]+)\/([^/]+)\/(summary|encounter-commands|adt-commands)$/);
 if(match){const patient=match[1],encounter=match[2];if(match[3]==='summary'){if(fixture.deniedRead){fixture.deniedRead=false;reply(res,403,{error:'synthetic_denied'});return;}const wrong=fixture.wrongScope;fixture.wrongScope=false;reply(res,200,{patientId:wrong?P2:patient,encounterId:encounter,data:{revision:fixture.revision,stage:'PLANNED'}});return;}
 let raw='';for await(const chunk of req)raw+=chunk;const command=JSON.parse(raw);fixture.commands.push({patient,encounter,...command});if(fixture.hold)await fixture.hold.promise;
 if(fixture.status){const status=fixture.status;fixture.status=0;reply(res,status,{error:'synthetic_failure'});return;}
 fixture.revision++;reply(res,200,{revision:fixture.revision});return;}
 reply(res,404,{error:'synthetic_fixture_unavailable'});
 }catch{reply(res,500,{error:'synthetic_fixture_error'});}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);const nativeDialogs=[];page.on('dialog',dialog=>{nativeDialogs.push(dialog.message());return dialog.accept();});page.on('pageerror',e=>console.error('M04_FIXTURE_CLIENT_ERROR',e.message));
 const ready=()=>page.locator('[data-encounter-status="ready"]').waitFor({state:'attached'}),button=name=>page.getByRole('button',{name,exact:true});
 const banner=prefix=>page.locator(`[data-patient-context="${prefix}"]`);
 const shows=async(prefix,patient,encounter)=>{await banner(prefix).getByText(NUMBERS[patient]).first().waitFor();const words=(await banner(prefix).innerText()).toLowerCase();return words.includes(encounter.slice(0,8));};
 const pickPatient=async(prefix,patient)=>{await page.locator(`#${prefix}-patient option[value="${patient}"]`).waitFor({state:'attached'});await page.locator(`#${prefix}-patient`).selectOption(patient);};
 const pickVisit=async(prefix,encounter)=>{await page.locator(`#${prefix}-encounter option[value="${encounter}"]`).waitFor({state:'attached'});await page.locator(`#${prefix}-encounter`).selectOption(encounter);};
 const state=name=>page.locator(`[data-encounter-status="${name}"]`).waitFor({state:'attached'}),openFirst=()=>page.locator('a.button-open').first().click();
 await page.goto(origin);await openFirst();await ready();assert.equal(await shows('es',P,E),true);assert.equal(page.url().includes(P)||page.url().includes(E),false);pass();
 // Leaving the visit takes its status and its actions away until another visit is chosen; choosing one opens it.
 await button('Change patient').click();await pickPatient('es',P);await page.locator('#es-encounter').waitFor();assert.equal(await button('Record arrival').isDisabled(),true);assert.equal(await page.locator('[data-encounter-stage]').count(),0);assert.equal(fixture.commands.length,0);pass();
 await pickVisit('es',E2);await ready();assert.equal(await shows('es',P,E2),true);fixture.hold=defer();await button('Record arrival').click();await state('saving');assert.equal(await button('Change patient').isDisabled(),true);assert.equal(await button('Record arrival').isDisabled(),true);fixture.hold.resolve();fixture.hold=null;await state('done');assert.equal(fixture.commands.at(-1).encounter,E2);assert.equal(fixture.commands.at(-1).expectedRevision,1);pass();
 fixture.status=503;await button('Record arrival').click();await state('unavailable');const id=fixture.commands.at(-1).commandId,sent=fixture.commands.length;await button('Record arrival').click();await state('done');assert.equal(fixture.commands.length,sent+1);assert.equal(fixture.commands.at(-1).commandId,id);pass();
 fixture.deniedRead=true;await button('Record arrival').click();await state('denied');assert.equal(await page.locator('#es-patient').inputValue(),'');assert.equal(await banner('es').count(),0);assert.equal(await button('Record arrival').isDisabled(),true);assert.equal(await page.locator('[data-encounter-status="done"]').count(),0);pass();
 await page.evaluate(()=>window.__go('/workforce/admissions/encounter-worklist'));await openFirst();await ready();await page.getByRole('link',{name:'Admission assessment',exact:true}).click();await ready();assert.equal(await shows('ad',P,E),true);assert.equal(await page.locator('nav').count(),0);assert.equal((await page.locator('#root').innerText()).includes('M04-S03'),false);pass();
 // Typed text: the page asks in its own dialog. Staying keeps patient and text; leaving clears both.
 const answer=async leave=>{const asked=page.locator('dialog[open]');await asked.waitFor();await asked.locator('button')[leave?'last':'first']().click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'));};
 await page.locator('#ad-reason').fill('SYNTHETIC UNSAVED');await button('Change patient').click();await answer(false);assert.equal(await shows('ad',P,E),true);assert.equal(await page.locator('#ad-reason').inputValue(),'SYNTHETIC UNSAVED');await button('Change patient').click();await answer(true);await page.locator('#ad-patient').waitFor();await page.waitForFunction(()=>document.querySelector('#ad-reason')?.value==='').catch(()=>{});assert.equal(await page.locator('#ad-reason').inputValue(),'');assert.equal(await page.locator('#ad-patient').inputValue(),'');assert.equal(await banner('ad').count(),0);pass();
 await page.locator('select').first().selectOption('fr');await page.getByRole('heading',{name:/^Admissions$/}).first().waitFor();await page.setViewportSize({width:360,height:800});assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth<=360),true);pass();
 assert.deepEqual(nativeDialogs,[],'the page asks in its own dialog');
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes(P)||storage.includes('SYNTHETIC UNSAVED'),false);pass();
 console.log(JSON.stringify({scope:'synthetic_api_fixture_real_react_chrome',assertions,sourceSHA256:createHash('sha256').update(await readFile(source)).digest('hex'),liveHospitalIntegration:false}));await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
