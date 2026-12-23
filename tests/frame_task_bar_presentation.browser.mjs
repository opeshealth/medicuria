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
 const frameNames=["HrFrame","NutritionFrame","AnFrame","ContentFrame","OfFrame","FlFrame","RlFrame"];
 const imports=kinds.map((kind,i)=>`import {${frameNames[i]} as Frame${i},NAV as Nav${i},dictionaries as Dict${i}} from ${JSON.stringify(path.join(root,'apps/web/components',kind,'ui.tsx'))};`).join('\n');
 await writeFile(entry,`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';${imports}const frames=[${kinds.map((kind,i)=>`{kind:'${kind}',Frame:Frame${i},nav:Nav${i},dictionaries:Dict${i}}`).join(',')}];window.__frames=frames.map(({kind,nav,dictionaries})=>({kind,nav,dictionaries}));function Fixture(){const [choice,setChoice]=useState({kind:'hr',index:0});window.__choose=setChoice;const {Frame,nav}=frames.find(f=>f.kind===choice.kind),item=nav[choice.index],active=item.slug||item.screen||(choice.kind==='analytics'?item.key.slice(4):item.href.split('/').at(-1));return <Frame key={choice.kind} active={active} title="app.title" intro="hub.intro"><p role="note">SYNTHETIC SAFETY NOTICE</p><button type="button">Fixture action</button></Frame>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry,output:{path:temporary,filename:'bundle.js'},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react:reactRoot,'react-dom':reactDomRoot,'next/link$':link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
 const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://frame.fixture/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'}));await page.goto('https://frame.fixture/');await page.addScriptTag({content:await readFile(path.join(temporary,'bundle.js'),'utf8')});
 const frames=await page.evaluate(()=>window.__frames),codePattern=/M[0-9]{2}(?:-S[0-9]{2})?/g;
 if(process.argv.includes('--probe-visible-codes')){
  const observed=[];for(const frame of frames){await page.evaluate(kind=>window.__choose({kind,index:0}),frame.kind);await page.getByRole('heading',{level:1,name:frame.dictionaries.en['app.title'],exact:true}).waitFor();observed.push({frame:frame.kind,visibleTechnicalTokens:(await page.locator('header,nav').allInnerTexts()).join(' ').match(codePattern)||[]});}
  console.log(JSON.stringify({controlledRendering:true,before:observed}));assert.equal(observed.reduce((n,row)=>n+row.visibleTechnicalTokens.length,0),0,'technical identifiers are visible in the existing frame headers and task bars');
 }else{
  const catalog=JSON.parse(await readFile(path.join(root,'apps/web/lib/app-shell/catalog.json'),'utf8'));const canonical=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>[s.id,s.route]))));
  for(const width of [320,1440])for(const language of ['en','fr'])for(const frame of frames)for(let index=0;index<frame.nav.length;index++){
   const item=frame.nav[index],dictionary=frame.dictionaries[language];await page.setViewportSize({width,height:1000});await page.evaluate(choice=>window.__choose(choice),{kind:frame.kind,index});await page.locator('select').first().selectOption(language);await page.getByRole('heading',{level:1,name:dictionary['app.title'],exact:true}).waitFor();await page.locator('header [data-screen-id="'+item.id+'"]').waitFor();
   assert.equal((await page.locator('header,nav').allInnerTexts()).join(' ').match(codePattern),null,frame.kind+' technical text');
   const links=page.locator('nav a');assert.equal(await links.count(),frame.nav.length);
   for(let j=0;j<frame.nav.length;j++){const target=frame.nav[j],expectedHref=frame.kind==='content'?(canonical.get(target.id)||target.href):target.href;assert.equal(await links.nth(j).innerText(),dictionary[target.key]);assert.equal(await links.nth(j).getAttribute('href'),expectedHref);assert.equal(await links.nth(j).getAttribute('data-screen-id'),target.id);assert.equal(await links.nth(j).getAttribute('aria-current'),j===index?'page':null);}
   assert.equal(await page.locator('header [data-screen-id]').getAttribute('data-screen-id'),item.id);assert.equal(await page.locator('header [data-screen-id]').textContent(),dictionary['app.subtitle']);assert.equal(await page.locator('a[href="#content"]').count(),1);assert.equal(await page.getByRole('note').innerText(),'SYNTHETIC SAFETY NOTICE');assert.equal(await page.getByRole('button',{name:'Fixture action',exact:true}).isEnabled(),true);assertionGroups++;
  }
  await context.setOffline(true);await page.getByRole('status').waitFor();assert.equal(await page.getByRole('status').innerText(),frames.at(-1).dictionaries.fr['state.offline']);await context.setOffline(false);await page.getByRole('status').waitFor({state:'detached'});assertionGroups++;
  assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'real_React_StrictMode_Chrome_frame_presentation_only',taskStates:frames.reduce((n,f)=>n+f.nav.length,0),widths:[320,1440],languages:['en','fr'],assertionGroups,liveServiceOrAuthority:false}));
 }
 await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
