/* Real React editor in Chrome with explicitly synthetic same-origin API fixtures.
 * This verifies client persistence/error/race behavior, not live hospital integration. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:https";
import {execFileSync} from "node:child_process";
import {once} from "node:events";
import {createHash} from "node:crypto";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m05-m06-send-"));
const source=path.join(root,"apps/web/components/notes/M05TaskLinks.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");





let server,browser,assertions=0;const pass=()=>assertions++;
const P='11111111-1111-4111-8111-111111111111',E='22222222-2222-4222-8222-222222222222';
try{
 const loader=path.join(temporary,'loader.cjs'),empty=path.join(temporary,'empty.cjs'),link=path.join(temporary,'link.cjs'),entry=path.join(temporary,'entry.tsx');
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,onClick,...props}){return React.createElement('a',{...props,onClick:e=>{onClick?.(e);e.preventDefault();}},children);};`);
 const helper=path.join(root,'apps/web/lib/clinical-notes-and-diagnoses/observation-handoff.ts');
 await writeFile(entry,`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {M05TaskLinks} from ${JSON.stringify(source)};import {takeObservationCaptureHandoff} from ${JSON.stringify(helper)};import {takeContext as takeNoteContext} from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/task-context.ts"))};window.__takeNote=takeNoteContext;window.__takeObservation=takeObservationCaptureHandoff;document.addEventListener('click',event=>{if(window.__cancel&&event.target.closest?.('#top-task')){event.preventDefault();event.stopPropagation();}},true);function Fixture(){const [ctx,setCtx]=useState(null),[dirty,setDirty]=useState(false);window.__setContext=setCtx;window.__setDirty=setDirty;return <div data-current={ctx?.patient||''}><button id='top-task' onClick={event=>{if(!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)window.dispatchEvent(new CustomEvent('medicuria:navigation-intent',{detail:window.__target||'/workforce/observations/observation-capture'}));}}>Existing top navigation fixture</button><M05TaskLinks from='M05-S02' targets={['M05-S03']} ctx={ctx} lang='en' dirty={dirty}/></div>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry,output:{path:temporary,filename:'bundle.js'},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react:reactRoot,'react-dom':reactDomRoot,'next/link$':link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 // Self-signed loopback HTTPS is isolated to this fixture; this test makes no TLS qualification claim.
 const pfx=path.join(temporary,'fixture.p12');execFileSync(process.env.KEYTOOL_PATH||'keytool',['-genkeypair','-alias','fixture','-keyalg','RSA','-keysize','2048','-validity','1','-dname','CN=127.0.0.1','-ext','SAN=ip:127.0.0.1','-storetype','PKCS12','-keystore',pfx,'-storepass','synthetic-fixture-only'],{stdio:'pipe'});
 server=createServer({pfx:await readFile(pfx),passphrase:'synthetic-fixture-only'},async(req,res)=>{if(req.url==='/bundle.js'){res.setHeader('content-type','application/javascript');res.end(await readFile(path.join(temporary,'bundle.js')));return;}res.setHeader('content-type','text/html');res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M05 sending-side fixture</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`https://127.0.0.1:${server.address().port}`;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});const context=await browser.newContext({ignoreHTTPSErrors:true}),page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>console.error('M05_M06_FIXTURE_CLIENT_ERROR',error.message));page.on('dialog',dialog=>dialog.dismiss());await page.goto(origin);
 const top=()=>page.getByRole('button',{name:'Existing top navigation fixture',exact:true}),take=()=>page.evaluate(()=>window.__takeObservation());
 const cookie=async value=>{await context.addCookies([{name:'__Host-synq_ops_csrf',value,url:origin,secure:true,sameSite:'Strict'}]);};
 await cookie('synthetic-session-a');assert.equal(await page.evaluate(()=>document.cookie.includes('__Host-synq_ops_csrf=')),true);
 await top().click();assert.equal(await take(),null);pass();
 await page.evaluate(({patient,encounter})=>window.__setContext({patient,encounter,note:patient,body:'UNSENT SYNTHETIC TEXT'}),{patient:P,encounter:E});await page.locator(`[data-current="${P}"]`).waitFor();await top().click();assert.deepEqual(await take(),{patient:P,encounter:E});assert.equal(await take(),null);pass();
 for(const destination of ['https://untrusted.invalid/workforce/observations/observation-capture','/workforce/observations/observation-verification-queue','/workforce/observations/observation-capture?patient=bad','/workforce/observations/observation-capture#bad']){await page.evaluate(()=>window.__target='/workforce/observations/observation-capture');await top().click();await page.evaluate(value=>window.__target=value,destination);await top().click();assert.equal(await take(),null);}pass();
 await page.evaluate(()=>window.__target='/workforce/observations/observation-capture');await top().click({modifiers:['Control']});assert.equal(await take(),null);await page.evaluate(()=>window.__cancel=true);await top().click();assert.equal(await take(),null);await page.evaluate(()=>window.__cancel=false);pass();
 await top().click();await page.evaluate(()=>window.__setContext(null));await page.locator('[data-current=""]').waitFor();assert.equal(await take(),null);await top().click();assert.equal(await take(),null);pass();
 await page.evaluate(({patient,encounter})=>window.__setContext({patient,encounter}),{patient:P,encounter:E});await page.locator(`[data-current="${P}"]`).waitFor();await top().click();await cookie('synthetic-session-b');assert.equal(await take(),null);await top().click();assert.equal(await take(),null);pass();
 await page.evaluate(()=>window.__setContext(null));await page.locator('[data-current=""]').waitFor();await page.evaluate(({patient,encounter})=>window.__setContext({patient,encounter}),{patient:P,encounter:E});await page.locator(`[data-current="${P}"]`).waitFor();
 await top().click();await context.clearCookies();assert.equal(await take(),null);await top().click();assert.equal(await take(),null);pass();
 await cookie('synthetic-session-b');await top().click();await page.evaluate(()=>window.__setDirty(true));await page.getByRole('link',{name:'Record a diagnosis',exact:true}).click();assert.equal(await take(),null);
 // Unsaved text: the page asks in its own dialog; staying keeps the person here and nothing is carried.
 const asked=page.locator('dialog[open]');await asked.waitFor();assert.match(await asked.innerText(),/You have unsaved changes/);await page.keyboard.press('Escape');await asked.waitFor({state:'detached'});assert.equal(new URL(page.url()).pathname,'/');assert.equal(await take(),null);pass();
 // Codex regression: a shell intent to the named note editor must preserve verified encounter context.
 await page.evaluate(()=>{window.__setDirty(false);window.__setContext(null);});await page.locator('[data-current=""]').waitFor();
 await page.evaluate(({patient,encounter})=>{window.__setContext({patient,encounter});window.__target="/workforce/clinical-notes/note-editor";},{patient:P,encounter:E});await page.locator(`[data-current="${P}"]`).waitFor();
 await top().click();assert.deepEqual(await page.evaluate(()=>window.__takeNote()),{patient:P,encounter:E});assert.equal(await page.evaluate(()=>window.__takeNote()),null);pass();
 await page.evaluate(()=>window.__target='/workforce/clinical-notes/diagnosis-and-problem-list');await top().click();assert.deepEqual(await page.evaluate(()=>window.__takeNote()),{patient:P,encounter:E});pass();
 for(const target of ["/workforce/clinical-notes/note-editor?patient=bad","/workforce/clinical-notes/note-editor#bad","https://untrusted.invalid/workforce/clinical-notes/note-editor","/workforce/observations/observation-verification-queue"]){
  await page.evaluate(value=>window.__target=value,target);await top().click();assert.equal(await page.evaluate(()=>window.__takeNote()),null);
 }pass();
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes(P)||storage.includes(E)||storage.includes('UNSENT SYNTHETIC TEXT'),false);pass();
 console.log(JSON.stringify({scope:'synthetic_sender_real_react_strictmode_chrome',transport:'self_signed_loopback_fixture_no_tls_qualification',assertions,sourceSHA256:createHash('sha256').update(await readFile(source)).digest('hex'),liveHospitalIntegration:false}));await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
