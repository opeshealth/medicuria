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
 await writeFile(path.join(dir,'entry.tsx'),`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {TypedSpecialtyFields} from ${JSON.stringify(path.join(root,'apps/web/components/specialty/TypedSpecialtyFields.tsx'))};import {encodeAnswers} from ${JSON.stringify(path.join(root,'apps/web/lib/specialty/typed-form.ts'))};
 const nodes={text:{kind:'TEXT',maxLength:100},decimal:{kind:'DECIMAL',precision:18,scale:9},date:{kind:'DATE'},time:{kind:'INSTANT'},flag:{kind:'BOOLEAN'},choice:{kind:'ENUM',values:['ONE','TWO']},code:{kind:'CODE',system:'urn:synthetic',version:'1'},ref:{kind:'REF',modules:['M11'],recordKinds:['RESULT']},group:{kind:'OBJECT',properties:{text:{kind:'TEXT',maxLength:100}},required:['text']},rows:{kind:'LIST',minItems:1,maxItems:2,item:{kind:'OBJECT',properties:{value:{kind:'DECIMAL',precision:18,scale:9}},required:['value']}},secret:{kind:'TEXT',maxLength:100}};
 const fields=Object.entries(nodes).map(([id,node])=>({id,stableKey:id,labelEn:'Synthetic '+id,labelFr:'Synthétique '+id,type:id==='secret'?'restricted':'typed',required:false,allowedStates:['KNOWN','UNKNOWN','DECLINED'],node}));
 const labels={'choice.ONE':{en:'First',fr:'Premier'},'choice.TWO':{en:'Second',fr:'Deuxième'},'group.text':{en:'Nested text',fr:'Texte imbriqué'},'rows.*.value':{en:'Row value',fr:'Valeur de ligne'}};
 const choices={code:[{key:'approved',label:{en:'Synthetic code',fr:'Code synthétique'},value:{system:'urn:synthetic',version:'1',code:'A'}},{key:'wrong',label:{en:'WRONG VERSION',fr:'MAUVAISE VERSION'},value:{system:'urn:synthetic',version:'2',code:'A'}}],ref:[{key:'owner',label:{en:'Synthetic owner record',fr:'Dossier synthétique'},value:{ownerModule:'M11',recordKind:'RESULT',recordRef:'17200000-0000-4000-8000-000000000001',revision:1}},{key:'wrong',label:{en:'WRONG OWNER',fr:'MAUVAIS PROPRIÉTAIRE'},value:{ownerModule:'M12',recordKind:'RESULT',recordRef:'17200000-0000-4000-8000-000000000001',revision:1}}]};
 function Fixture(){const [answers,setAnswers]=useState({}),[access,setAccess]=useState(Object.fromEntries(fields.map(f=>[f.id,'allowed']))),[scope,setScope]=useState('a'),[language,setLanguage]=useState('en');window.__answers=()=>answers;window.__encode=()=>encodeAnswers(fields,answers);window.__deny=()=>setAccess({});window.__restore=()=>setAccess(Object.fromEntries(fields.map(f=>[f.id,'allowed'])));window.__lang=setLanguage;window.__scope=()=>{setScope('b');setAnswers({});};return <TypedSpecialtyFields contextKey={scope} fields={fields} answers={answers} access={access} language={language} labels={labels} choices={choices} onChange={(id,value)=>setAnswers(a=>({...a,[id]:value}))}/>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry:path.join(dir,'entry.tsx'),output:{path:dir,filename:'bundle.js'},module:{rules:[{test:/\.tsx?$/,use:path.join(dir,'ts.cjs')},{test:/\.css$/,use:path.join(dir,'css.cjs')}]},resolve:{extensions:['.tsx','.ts','.mjs','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react,'react-dom':reactDom,'next/link$':path.join(dir,'link.cjs')}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
 const context=await browser.newContext(),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await context.addCookies([{name:'__Host-synq_ops_csrf',value:'synthetic-session',url:'https://fixture.invalid/',secure:true,sameSite:'Strict'}]);

 const styles=await trackedStylesheets(root,page);
 await page.route('https://fixture.invalid/**',async route=>{if(await styles.serve(route,new URL(route.request().url())))return;await route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body><main id="root"></main></body></html>'});});
 await page.goto('https://fixture.invalid/');await page.addStyleTag({content:await readFile(path.join(root,'apps/web/app/globals.css'),'utf8')+'\n'+await readFile(path.join(root,'apps/web/components/specialty/specialty-clinical.module.css'),'utf8')});await page.addScriptTag({content:await readFile(path.join(dir,'bundle.js'),'utf8')});
 await page.locator('#state-text').selectOption('KNOWN');await page.locator('#typed-text').fill('<script>SYNTHETIC TEXT</script>');
 await page.locator('#state-decimal').selectOption('KNOWN');await page.locator('#typed-decimal').fill('9007199254740993');
 await page.locator('#state-date').selectOption('KNOWN');await page.locator('#typed-date').fill('2026-12-05');
 await page.locator('#state-time').selectOption('KNOWN');await page.locator('#typed-time').fill('2026-12-05T12:00:00+01:00');
 await page.locator('#state-flag').selectOption('KNOWN');await page.locator('#typed-flag').selectOption('false');
 await page.locator('#state-choice').selectOption('KNOWN');await page.locator('#typed-choice').selectOption('TWO');
 await page.locator('#state-code').selectOption('KNOWN');await page.locator('#typed-code').selectOption('approved');
 await page.locator('#state-ref').selectOption('KNOWN');await page.locator('#typed-ref').selectOption('owner');
 assert.equal(await page.getByRole('option',{name:/WRONG/}).count(),0);assertions++;
 await page.locator('#state-group').selectOption('KNOWN');await page.getByLabel('Nested text',{exact:true}).fill('SYNTHETIC NESTED');
 await page.locator('#state-rows').selectOption('KNOWN');await page.getByRole('button',{name:'Add row',exact:true}).click();await page.getByLabel('Row value',{exact:true}).fill('1.2300');await page.getByRole('button',{name:'Add row',exact:true}).click();await page.getByLabel('Row value',{exact:true}).nth(1).fill('2.3400');assert.equal(await page.getByRole('button',{name:'Add row',exact:true}).isDisabled(),true);assertions++;
 await page.getByRole('button',{name:'Remove row 1',exact:true}).click();assert.equal(await page.getByLabel('Row value',{exact:true}).inputValue(),'2.3400');assertions++;
 assert.equal(await page.locator('#typed-secret').count(),0);await page.getByRole('button',{name:'Open restricted field'}).click();await page.locator('#state-secret').selectOption('KNOWN');await page.locator('#typed-secret').fill('SYNTHETIC RESTRICTED');await page.getByRole('button',{name:'Hide restricted field'}).click();assert.equal(await page.locator('#typed-secret').count(),0);assertions++;
 const wire=await page.evaluate(()=>window.__encode());assert.ok(wire.includes('"value":9007199254740993'));assert.equal(JSON.parse(wire).flag.value,false);assert.equal(JSON.parse(wire).rows.value[0].value,2.34);assertions+=3;
 await page.locator('#state-text').selectOption('UNKNOWN');assert.equal(await page.locator('#typed-text').count(),0);await page.getByLabel('Reason',{exact:true}).fill('Not collected');assert.deepEqual((await page.evaluate(()=>window.__answers())).text,{state:'UNKNOWN',reason:'Not collected'});assertions++;
 for(const width of [320,390,768,1440])for(const lang of ['en','fr']){await page.setViewportSize({width,height:1100});await page.evaluate(lang=>window.__lang(lang),lang);await page.getByText(lang==='fr'?'Synthétique rows':'Synthetic rows',{exact:true}).first().waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.ok(await page.locator('input,textarea,select').evaluateAll(es=>es.every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)));assertions+=2;}
 await page.evaluate(()=>window.__lang('en'));await page.getByRole('button',{name:'Open restricted field'}).click();await page.evaluate(()=>window.__deny());await page.waitForFunction(()=>document.querySelectorAll('input,select,textarea').length===0);assert.equal(await page.getByText('SYNTHETIC RESTRICTED').count(),0);assertions++;
 await page.evaluate(()=>window.__restore());await page.getByRole('button',{name:'Open restricted field'}).waitFor();assert.equal(await page.locator('#typed-secret').count(),0);assertions++;
 await page.getByRole('button',{name:'Open restricted field'}).click();await page.locator('#typed-secret').waitFor();await page.evaluate(()=>window.__scope());await page.getByRole('button',{name:'Open restricted field'}).waitFor();assert.equal(await page.locator('#typed-secret').count(),0);assert.deepEqual(await page.evaluate(()=>window.__answers()),{});assertions+=2;
 styles.verify();assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'synthetic_typed_renderer_actual_React_Chrome',assertions,clinicalActivation:false}));await context.close();
}finally{await browser?.close();await rm(dir,{recursive:true,force:true});}
