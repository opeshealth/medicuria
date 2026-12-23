/* Real React/Chrome, synthetic same-origin API fixtures. No live clinical writes or acceptance claim. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-frame-task-bars-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertionGroups=0;const errors=[];
const kinds=["hr","nutrition","analytics","content","offline","fleet","reliability"];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){const prefix=require('node:path').basename(require('node:path').dirname(this.resourcePath))+'__';const names={};const text=source.replace(/\\.([A-Za-z_][A-Za-z0-9_-]*)/g,(_,key)=>'.'+(names[key]=prefix+key));return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default "+JSON.stringify(names)+";";};`);
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=({children,...props})=>React.createElement('a',props,children);`);
 // The seven page frames and the screens each one carries. The menu of the application moves between them: a frame has no list of links of its own.
 const FRAMES={hr:["HrFrame","M24",6,[]],nutrition:["NutritionFrame","M26",4,["worklist","orders","production","delivery"]],analytics:["AnFrame","M28",5,["dashboard","clinical","financial","reports","exports"]],
  content:["ContentFrame","M30",5,["terminology","formulary","packages","approvals","activation"]],offline:["OfFrame","M38",5,["status","queue","conflicts","transfers","history"]],
  fleet:["FlFrame","M39",6,["fleet","provisioning","qualification","releases","migration","configuration"]],reliability:["RlFrame","M40",7,["health","incidents","backups","recovery","validation","telemetry","posture"]]};
 const web=file=>JSON.stringify(path.join(root,'apps/web',file));
 const imports=kinds.map((kind,i)=>`import {${FRAMES[kind][0]} as Frame${i}} from ${web('components/'+kind+'/ui.tsx')};import {dictionaries as Dict${i}} from ${web('lib/'+kind+'/i18n.ts')};`).join('\n');
 const rows=kinds.map((kind,i)=>{const [,code,count,keys]=FRAMES[kind];return `{kind:'${kind}',Frame:Frame${i},dictionaries:Dict${i},screens:${JSON.stringify(Array.from({length:count},(_,n)=>({id:`${code}-S0${n+1}`,active:keys[n]??null})))}}`;}).join(',');
 await writeFile(entry,`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {ShellControls} from ${web('components/app-shell/ShellControls.tsx')};import {screenLabel} from ${web('lib/app-shell/workforce-routes.mjs')};${imports}
const frames=[${rows}];
// Words of one real page of each area; nutrition and content also take their title from there.
const INTRO={hr:'dir.intro',nutrition:'dl.intro',analytics:'db.intro',content:'ac.intro',offline:'cf.intro',fleet:'fl.intro',reliability:'hl.intro'},introOf=kind=>INTRO[kind],titleOf=kind=>kind==='content'?'ac.title':'dl.title';
// Nutrition and content are given their title by the page; the others take the words of the menu.
window.__frames=frames.map(({kind,dictionaries,screens})=>({kind,offline:{en:dictionaries.en['state.offline'],fr:dictionaries.fr['state.offline']},intro:{en:dictionaries.en[introOf(kind)],fr:dictionaries.fr[introOf(kind)]},
 screens:screens.map(s=>({...s,title:['nutrition','content'].includes(kind)?{en:dictionaries.en[titleOf(kind)],fr:dictionaries.fr[titleOf(kind)]}:{en:screenLabel(s.id,'en'),fr:screenLabel(s.id,'fr')}}))}));
const Alone=({children})=><>{children}</>;
function Fixture(){const [choice,setChoice]=useState({kind:'hr',index:0,inShell:false});window.__choose=setChoice;const {Frame,screens}=frames.find(f=>f.kind===choice.kind),item=screens[choice.index],Around=choice.inShell?ShellControls:Alone;
 return <Around><Frame key={choice.kind} screen={item.id} active={item.active} title={titleOf(choice.kind)} intro={introOf(choice.kind)}><p role="note">SYNTHETIC SAFETY NOTICE</p><button type="button">Fixture action</button></Frame></Around>;}
createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry,output:{path:temporary,filename:'bundle.js'},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react:reactRoot,'react-dom':reactDomRoot,'next/link$':link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
 const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://frame.fixture/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'}));await page.goto('https://frame.fixture/');await page.addScriptTag({content:await readFile(path.join(temporary,'bundle.js'),'utf8')});
 const frames=await page.evaluate(()=>window.__frames),codePattern=/M[0-9]{2}(?:-S[0-9]{2})?/g;
 {
  for(const width of [320,1440])for(const language of ['en','fr'])for(const frame of frames)for(let index=0;index<frame.screens.length;index++){
   const item=frame.screens[index],label=`${frame.kind} ${item.id} ${language} ${width}`;await page.setViewportSize({width,height:1000});
   // On its own the page offers the language; inside the application the top bar does, and the page repeats neither language nor menu.
   await page.evaluate(choice=>window.__choose(choice),{kind:frame.kind,index,inShell:false});await page.locator('select').first().selectOption(language);
   const title=page.getByRole('heading',{level:1,name:item.title[language],exact:true});await title.waitFor();
   await page.evaluate(choice=>window.__choose(choice),{kind:frame.kind,index,inShell:true});await page.waitForFunction(()=>!document.querySelector('#root select'));
   await title.waitFor();assert.equal(await page.locator('h1').count(),1,label+' one title');
   assert.equal(await page.locator(`[data-screen-id="${item.id}"]`).count(),1,label+' names its screen');assert.equal(await page.locator('[data-screen-id]').count(),1,label+' and no other');
   assert.equal(await page.locator('nav').count(),0,label+' does not repeat the menu');
   assert.equal(await page.locator('p').filter({hasText:frame.intro[language]}).count(),1,label+' says what the page is for');
   assert.equal((await page.locator('#root').innerText()).match(codePattern),null,label+' shows no technical text');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+' fits the width');
   assert.equal(await page.getByRole('note').innerText(),'SYNTHETIC SAFETY NOTICE');assert.equal(await page.getByRole('button',{name:'Fixture action',exact:true}).isEnabled(),true);assertionGroups++;
  }
  await context.setOffline(true);await page.getByRole('status').waitFor();assert.equal(await page.getByRole('status').innerText(),frames.at(-1).offline.fr);await context.setOffline(false);await page.getByRole('status').waitFor({state:'detached'});assertionGroups++;
  assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'real_React_StrictMode_Chrome_frame_presentation_only',taskStates:frames.reduce((n,f)=>n+f.screens.length,0),widths:[320,1440],languages:['en','fr'],assertionGroups,liveServiceOrAuthority:false}));
 }
 await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
