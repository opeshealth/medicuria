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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m11-workflow-"));
const source=path.join(root,"apps/web/components/lab/LabWorkbench.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");



let server,browser,assertions=0;
const pass=()=>assertions++;
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",SA="33333333-3333-4333-8333-333333333333",SB="44444444-4444-4444-8444-444444444444",R="55555555-5555-4555-8555-555555555555";
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const specimen=(id,order,status)=>({specimenId:id,orderId:order,accessionNo:id===SA?'LABABCDEFGH23':'LABBCDEFGH234',specimenTypeCode:'SYNTHETIC_TYPE',status,orderStatus:'RECEIVED',priority:'ROUTINE'});
const order=(id,status)=>({orderId:id,patientId:id,priority:'ROUTINE',status,tests:[id===A?'SYNTHETIC_A':'SYNTHETIC_B'],panels:[{testCode:id===A?'SYNTHETIC_A':'SYNTHETIC_B',version:1,requiredAnalytes:['SYNTHETIC_ANALYTE','SYNTHETIC_SECOND'],missingAnalytes:['SYNTHETIC_SECOND']}],specimens:[specimen(id===A?SA:SB,id,status==='ACCEPTED'?'AWAITING_COLLECTION':'COLLECTED')]});
let fixture={orders:[order(A,'ACCEPTED'),order(B,'COLLECTED')],hold:{},status:0,commands:[],resultStatus:'ENTERED'};
const reply=(res,status,value)=>{if(res.destroyed)return;res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,'loader.cjs'),css=path.join(temporary,'css.cjs'),link=path.join(temporary,'link.cjs'),entry=path.join(temporary,'entry.tsx');
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(source){const names=[...source.matchAll(/\\.([A-Za-z_][\\w-]*)/g)].map(m=>m[1]);return "module.exports="+JSON.stringify(Object.fromEntries(names.map(n=>[n,n])))+";";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,onClick,...props}){return React.createElement('a',{...props,onClick:e=>{onClick?.(e);if(!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();window.__go(props.href);}}},children);};`);
 await writeFile(entry,`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {LabWorkbench} from ${JSON.stringify(source)};import {screenIdForHref} from ${JSON.stringify(path.join(root,'apps/web/lib/app-shell/workforce-routes.mjs'))};function Fixture(){const [screen,setScreen]=useState('M11-S01');window.__go=href=>{const id=screenIdForHref(href);if(!id)throw Error('Unknown fixture route');history.pushState({},'',href);setScreen(id);};return <LabWorkbench key={screen} screen={screen}/>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry,output:{path:temporary,filename:'bundle.js'},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react:reactRoot,'react-dom':reactDomRoot,'next/link$':link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost'),base='/api/lab/proxy/';
 if(url.pathname==='/'||url.pathname.startsWith('/workforce/')){res.setHeader('content-type','text/html');res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M11 fixture</title><link rel="stylesheet" href="/style.css"></head><body style="margin:0"><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
 if(url.pathname==='/bundle.js'){res.setHeader('content-type','application/javascript');res.end(await readFile(path.join(temporary,'bundle.js')));return;}
 if(url.pathname==='/style.css'){res.setHeader('content-type','text/css');res.end(await readFile(path.join(root,'apps/web/app/workforce/referrals/referrals.module.css'))+'\n'+await readFile(path.join(root,'apps/web/components/lab/lab-workspace.module.css')));return;}
 if(fixture.status){reply(res,fixture.status,{error:fixture.status===503?'module_not_authorized':'identity_denied'});return;}
 if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;fixture.commands.push({path:url.pathname,body:JSON.parse(raw)});reply(res,201,{accepted:true});return;}
 const route=url.pathname.slice(base.length);
 if(route==='orders'||route.startsWith('orders/status/')){reply(res,200,{orders:fixture.orders});return;}
 if(route==='worklist'){reply(res,200,{specimens:[specimen(SA,A,'RECEIVED')]});return;}
 if(route.startsWith('config/')){reply(res,200,{versions:[]});return;}
 if(route==='critical/open'){reply(res,200,{notifications:[]});return;}
 const match=route.match(/^orders\/([^/]+)(?:\/(results|reports))?$/);
 if(match){const id=match[1];if(match[2]==='results'){reply(res,200,{results:[{resultId:R,testCode:'SYNTHETIC_A',analyteCode:'SYNTHETIC_ANALYTE',valueNumeric:0,valueText:null,unit:'SYNTHETIC_UNIT',interpretation:'NOT_EVALUATED',source:'MANUAL',status:fixture.resultStatus}]});return;}
 if(match[2]==='reports'){reply(res,200,{reports:[]});return;}
 const data=structuredClone(fixture.orders.find(row=>row.orderId===id));if(fixture.hold[id])await fixture.hold[id].promise;reply(res,200,data);return;}
 reply(res,404,{error:'synthetic_fixture_route_unavailable'});
 }catch{reply(res,500,{error:'synthetic_fixture_error'});}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
 const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>console.error('M11_FIXTURE_CLIENT_ERROR',error.message));
 const select=()=>page.getByRole('button',{name:'Select',exact:true}),linkTo=name=>page.getByRole('link',{name,exact:true});
 // The handed-over order is written to the field by an effect after the first commit, so the field can exist and still be empty.
 const hasValue=async(field,expected)=>{await page.locator(field).waitFor();const until=Date.now()+5000;let actual;
  while((actual=await page.locator(field).inputValue())!==expected&&Date.now()<until)await page.waitForTimeout(20);
  assert.equal(actual,expected);};
 await page.goto(origin);await select().first().waitFor();assert.equal((await page.locator('main').innerText()).includes('Medicuria · M11'),false);pass();
 fixture.hold[A]=defer();await select().nth(0).click();await select().nth(1).click();await page.getByText('SYNTHETIC_B',{exact:false}).waitFor();fixture.hold[A].resolve();await page.waitForTimeout(50);assert.equal(await linkTo('Specimen collection').count(),0);assert.equal(await linkTo('Specimen receipt and rejection').count(),1);pass();
 await linkTo('Specimen receipt and rejection').click();await hasValue('#lp-ord',B);await page.getByRole('cell',{name:'LABBCDEFGH234',exact:true}).waitFor();assert.equal(page.url().includes(B),false);assert.equal(await page.locator('#lp-ord').evaluate(el=>getComputedStyle(el).fontSize),'20px');pass();
 await linkTo('Laboratory orders').click();await page.getByText('SYNTHETIC_B',{exact:false}).waitFor();assert.equal(await linkTo('Specimen receipt and rejection').count(),1);pass();
 await select().nth(0).click();await linkTo('Specimen collection').click();await hasValue('#lc-ord',A);await page.getByRole('cell',{name:'LABABCDEFGH23',exact:true}).waitFor();pass();
 await linkTo('Specimen receipt and rejection').click();await page.locator('#lp-ord').waitFor();await linkTo('Laboratory bench worklist').waitFor();await linkTo('Laboratory bench worklist').click();await page.getByRole('cell',{name:'LABABCDEFGH23',exact:true}).waitFor();await linkTo('Open result entry').click();await hasValue('#le-ord',A);await hasValue('#le-spec',SA);await page.getByRole('cell',{name:'0',exact:true}).waitFor();pass();
 await page.locator('#le-test').selectOption('SYNTHETIC_A');
 assert.deepEqual(await page.locator('#le-an option').allTextContents(),['—','SYNTHETIC_ANALYTE','SYNTHETIC_SECOND']);pass();
 await linkTo('Result verification and release').click();await hasValue('#lv-ord',A);await page.getByRole('cell',{name:'0',exact:true}).waitFor();pass();
 fixture.resultStatus='VERIFIED';await linkTo('Laboratory report and amendment').click();await hasValue('#lm-ord',A);await page.getByRole('cell',{name:'0',exact:true}).waitFor();pass();
 await page.locator('select').first().selectOption('fr');await page.getByRole('heading',{name:'Rapport de laboratoire et rectification',exact:true}).waitFor();assert.equal(await linkTo('Demandes de laboratoire').count(),1);pass();
 await page.setViewportSize({width:360,height:800});assert.equal(await page.locator('main').evaluate(el=>el.getBoundingClientRect().width<=360),true);assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth<=360),true);pass();
 // The preceding real language control selected French. A reload must keep that
 // preference, including terminal refusal/recovery controls in both scenarios.
 for(const status of [503,401]){
  fixture.status=status;
  const refused=page.waitForResponse(response=>new URL(response.url()).pathname.startsWith('/api/lab/proxy/')&&response.status()===status);
  await page.goto(origin);
  await refused;
  await page.getByRole('button',{name:'Réessayer la connexion',exact:true}).waitFor();
  assert.equal(await page.locator('main').getAttribute('lang'),'fr');
  assert.equal(await page.locator('select').first().inputValue(),'fr');
  await page.locator('[data-refusal="'+(status===503?'off':'signin')+'"][lang="fr"]').waitFor();
  assert.equal(await page.getByRole('button',{name:'Retry connection',exact:true}).count(),0);
  assert.equal(await select().count(),0);
  assert.equal(await page.getByRole('button',{name:'Accept order',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Accepter la demande',exact:true}).count(),0);
  pass();
 }
 assert.equal(fixture.commands.length,0);const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes(A)||storage.includes(SA),false);pass();
 console.log(JSON.stringify({scope:'synthetic_api_fixture_real_react_chrome',assertions,sourceSHA256:createHash('sha256').update(await readFile(source)).digest('hex'),liveHospitalIntegration:false}));await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
