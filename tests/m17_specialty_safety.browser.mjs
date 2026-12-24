/* Actual React and Chrome; synthetic API responses, never clinical acceptance. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {trackedStylesheets} from './tracked_stylesheets.mjs';
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core'),webpack=require('next/dist/compiled/webpack/webpack').webpack;
const dir=await mkdtemp(path.join(tmpdir(),'medicuria-m17-safety-'));
const react=path.dirname(require.resolve('react/package.json')),reactDom=path.dirname(require.resolve('react-dom/package.json'));
const A='17200000-0000-4000-8000-000000000001',B='17200000-0000-4000-8000-000000000002';
let browser,hold=null,delayA=false,denial=0,losePost=false,assertions=0;const errors=[],commands=[];
try{
 await writeFile(path.join(dir,'ts.cjs'),`const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=function(s){return ts.transpileModule(s,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(path.join(dir,'css.cjs'),'module.exports=()=>"export default new Proxy({},{get:(_,k)=>String(k)});";');
 await writeFile(path.join(dir,'link.cjs'),`const R=require(${JSON.stringify(react)});module.exports=({children,...p})=>R.createElement('a',{...p,onClick:e=>e.preventDefault()},children);`);
 await writeFile(path.join(dir,'entry.tsx'),`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {SpecialtyPackageScreen} from ${JSON.stringify(path.join(root,'apps/web/components/specialty/SpecialtyPackageScreen.tsx'))};import {SpecialtyWorkbench} from ${JSON.stringify(path.join(root,'apps/web/components/specialty/SpecialtyWorkbench.tsx'))};import {ALL_PACKAGE_SCREENS as PACKAGE_SCREENS} from ${JSON.stringify(path.join(root,'apps/web/lib/specialty/package-screens.ts'))};function Fixture(){const [id,setId]=useState('M17-S01');window.__screen=setId;const screen=PACKAGE_SCREENS.find(s=>s.id===id);return screen?<SpecialtyPackageScreen screen={screen}/>:<SpecialtyWorkbench screen={id}/>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry:path.join(dir,'entry.tsx'),output:{path:dir,filename:'bundle.js'},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:path.join(dir,'ts.cjs')},{test:/\.css$/,use:path.join(dir,'css.cjs')}]},resolve:{extensions:['.tsx','.ts','.mjs','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react,'react-dom':reactDom,'next/link$':path.join(dir,'link.cjs')}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
 const context=await browser.newContext(),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await context.addCookies([{name:'__Host-synq_ops_csrf',value:'synthetic-session',url:'https://fixture.invalid/',secure:true,sameSite:'Strict'}]);
 const calendarOnly=process.argv.includes('--calendar');
 const styles=await trackedStylesheets(root,page);let packageCode='CARDIOLOGY';
 const json=(route,status,value)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
 await page.route('https://fixture.invalid/**',async route=>{
  const request=route.request(),url=new URL(request.url()),rel=url.pathname.replace('/api/specialty/proxy/','');
  if(await styles.serve(route,url))return;
  if(url.pathname==='/'){await route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'});return;}
  if(!url.pathname.startsWith('/api/specialty/proxy/')){await json(route,503,{error:'unconfigured_fixture'});return;}
  if(denial){await json(route,denial,{error:denial===401?'authentication_required':'permission_denied'});return;}
  if(request.method()==='POST'){
   commands.push({route:rel,key:request.headers()['idempotency-key'],body:request.postData()});
   if(losePost){losePost=false;await route.abort('failed');return;}await json(route,201,{id:A,status:'ASSESSED',version:2});return;
  }
  if(rel==='list'){packageCode=url.searchParams.get('package')||'CARDIOLOGY';await json(route,200,[A,B].map(id=>({id,package_code:packageCode,patient_ref:id,status:'TREATMENT_FOLLOWUP',version:1,next_followup_due:id===A?"2026-05-29":null,followups_due:id===A?1:0})));return;}
  if(rel==='config'){await json(route,200,{packages:[{id:A,package_code:packageCode,status:'ACTIVE',version:1}],pathways:[],closureReasons:[]});return;}
  if(rel.startsWith('history/')){await json(route,200,[]);return;}
  if(rel.startsWith('detail/')){
   const id=rel.split('/')[1];if(id===A&&delayA)await new Promise(r=>{hold=r;});
   await json(route,200,{id,patient_ref:id,package_code:packageCode,status:'TREATMENT_FOLLOWUP',version:1,assessments:[{id,kind_code:'SPECIALTY_ASSESSMENT',content:JSON.stringify({text:id===A?'SYNTHETIC A HISTORY':'SYNTHETIC B HISTORY'}),recorded_at:'2026-12-05T10:00:00Z'}],followups:id===A?[{id:A,purpose_code:'CALENDAR_REVIEW',due_on:'2026-05-29',status:'SCHEDULED'}]:[],orderLinks:[]}).catch(()=>{});return;
  }
  await json(route,404,{error:'not_found'});
 });
 await page.goto('https://fixture.invalid/');if(!calendarOnly)await page.addStyleTag({content:await readFile(path.join(root,'apps/web/app/globals.css'),'utf8')+'\n'+await readFile(path.join(root,'apps/web/app/workforce/specialties/specialties.module.css'),'utf8')});
 await page.addScriptTag({content:await readFile(path.join(dir,'bundle.js'),'utf8')});
 const worklist=page.locator('tbody tr');
 await worklist.nth(1).waitFor();
 // The next follow-up column stands before the Open button: the date, and how many follow-ups are due.
 const due=row=>worklist.nth(row).locator('td').nth(3).innerText();
 assert.match(await due(0),/^2026-05-29\s*Follow-up due: 1$/);
 assert.equal((await due(1)).trim(),'—');
 await page.evaluate(()=>window.__screen('M17-S03'));
 const episode=page.locator('select').filter({has:page.locator('option[value="'+A+'"]')}).first();
 await episode.selectOption(A);
 const followup=page.locator('li').filter({hasText:'Calendar review'});
 await followup.waitFor();
 assert.equal((await followup.innerText()).split(' · ')[0],'2026-05-29');
 await episode.selectOption(B);
 await page.waitForFunction(()=>!/calendar.review/i.test(document.body.innerText));
 assert.deepEqual(errors,[]);
 if(calendarOnly){
  console.log(JSON.stringify({scope:'synthetic_API_actual_React_Chrome',screens:['M17-S01','M17-S03'],calendarAssertions:4}));
 }else{
 await page.evaluate(()=>window.__screen('M17-P03-S01'));
 const selector=()=>page.getByLabel(/^Specialty episode/);
 await selector().waitFor({timeout:5000}).catch(async e=>{throw Error(JSON.stringify({errors,body:await page.locator("body").innerText()}));});await selector().selectOption(A);await page.locator('form textarea').first().waitFor();
 await page.waitForFunction(()=>!document.querySelector('form textarea').disabled);await page.locator('form textarea').first().fill('SYNTHETIC A DRAFT');
 await selector().selectOption(B);await page.waitForFunction(()=>!document.querySelector('form textarea').disabled);assert.equal(await page.locator('form textarea').first().inputValue(),'');assertions++;
 delayA=true;await selector().selectOption(A);await page.waitForFunction(()=>document.querySelector('form textarea').disabled);await selector().selectOption(B);await page.waitForFunction(()=>!document.querySelector('form textarea').disabled);hold?.();delayA=false;
 await page.waitForTimeout(80);assert.equal(await selector().inputValue(),B);assert.equal(await page.getByText('SYNTHETIC A HISTORY',{exact:true}).count(),0);assertions++;
 await page.locator('form textarea').first().fill('SYNTHETIC B NOTE');losePost=true;
 await page.getByRole('button',{name:'Save specialty assessment',exact:true}).click();await page.getByRole('button',{name:'Retry the same request'}).waitFor();assert.equal(await selector().isDisabled(),true);assertions++;
 await page.getByRole('button',{name:'Retry the same request'}).click();await page.waitForFunction(()=>!document.querySelector('fieldset').disabled);assert.equal(commands.length,2);assert.deepEqual(commands[0],commands[1]);assert.equal(await page.locator('form textarea').first().inputValue(),'');assertions++;
 // Every existing specialty stage and shared workstation, with real CSS at narrow and wide widths.
 const ids=[...Array.from({length:8},(_,p)=>Array.from({length:3},(_,s)=>`M17-P${String(p+1).padStart(2,'0')}-S0${s+1}`)).flat(),...Array.from({length:4},(_,s)=>`M17-S0${s+1}`)];
 for(const width of [320,360,390,412,768,1024,1280,1440,1920]){
  await page.setViewportSize({width,height:1100});
  for(const lang of ['en','fr'])for(const id of ids){
   await page.evaluate(id=>window.__screen(id),id);await page.locator(`[data-screen-id="${id}"]`).first().waitFor();
   await page.getByLabel(/Language|Langue/).selectOption(lang);await page.locator('[data-workstation-state="ready"]').waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`${id} ${lang} ${width}`);assertions++;
  }
 }
 denial=403;await page.evaluate(()=>window.__screen('M17-P03-S01'));await page.locator('[data-workstation-state="forbidden"]').waitFor();assert.equal(await page.locator('textarea').count(),0);assertions++;
 styles.verify();assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'synthetic_API_actual_React_Chrome',screenVariants:28,widths:9,languages:2,assertions,commands:commands.length,clinicalAcceptance:false}));}
 await context.close();
}finally{hold?.();await browser?.close();await rm(dir,{recursive:true,force:true});}
