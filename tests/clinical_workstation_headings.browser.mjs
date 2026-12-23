import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-clinical-heading-presentation-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertionGroups=0;const errors=[];

try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){const prefix=require('node:path').basename(require('node:path').dirname(this.resourcePath))+'__';const names={};const text=source.replace(/\\.([A-Za-z_][A-Za-z0-9_-]*)/g,(_,key)=>'.'+(names[key]=prefix+key));return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default "+JSON.stringify(names)+";";};`);
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=({children,...props})=>React.createElement('a',props,children);`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);exports.useParams=()=>({});const router={refresh(){},push(){},replace(){},prefetch(){}};exports.useRouter=()=>router;');
 const paths={m14:'surgery-and-theatre/M14Workbench.tsx',m15:'blood-bank/BloodBankWorkbench.tsx',m16:'referrals/ReferralWorkbench.tsx',m17:'specialty/SpecialtyWorkbench.tsx',package:'specialty/SpecialtyPackageScreen.tsx'};
 const entryImports=Object.entries(paths).map(([kind,file])=>`import * as ${kind==='package'?'pkg':kind} from ${JSON.stringify(path.join(root,'apps/web/components',file))};`).join('\n');
 const loaderSource=`const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=function(source){if(/ReferralWorkbench|SpecialtyWorkbench/.test(this.resourcePath))source+='\\nexport const PRESENTATION_SCREENS=screens;';if(/BloodBankWorkbench\\.tsx$/.test(this.resourcePath))source+='\\nexport const PRESENTATION_SCREENS=Object.entries(TITLES).map(([id,title])=>({id,...title}));';return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`;await writeFile(loader,loaderSource);
 await writeFile(entry,`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import catalog from ${JSON.stringify(path.join(root,'apps/web/lib/app-shell/catalog.json'))};import {PACKAGE_SCREENS} from ${JSON.stringify(path.join(root,'apps/web/lib/specialty/package-screens.ts'))};import {STRINGS} from ${JSON.stringify(path.join(root,'apps/web/lib/surgery-and-theatre/theatre-workflow.ts'))};import {setShellLang} from ${JSON.stringify(path.join(root,'apps/web/lib/app-shell/lang-sync.ts'))};${entryImports}const descriptors=[...catalog.groups.flatMap(g=>g.modules).find(m=>m.id==='M14').screens.map(screen=>({kind:'m14',...screen})),...m15.PRESENTATION_SCREENS.map(screen=>({kind:'m15',...screen})),...m16.PRESENTATION_SCREENS.map(screen=>({kind:'m16',...screen})),...m17.PRESENTATION_SCREENS.map(screen=>({kind:'m17',...screen})),...PACKAGE_SCREENS.map(screen=>({...screen,form:screen.kind,kind:'package'}))];window.__descriptors=descriptors;window.__m14Strings=STRINGS;window.__language=setShellLang;function Fixture(){const [choice,setChoice]=useState(null);window.__show=setChoice;if(!choice)return <p>Fixture ready</p>;const Component={m14:m14.M14Workbench,m15:m15.BloodBankWorkbench,m16:m16.ReferralWorkbench,m17:m17.SpecialtyWorkbench,package:pkg.SpecialtyPackageScreen}[choice.kind];return <div data-fixture-instance={choice.serial}><Component key={choice.serial} screen={choice.kind==='package'?{...choice,kind:choice.form}:choice.id}/></div>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry,output:{path:temporary,filename:'bundle.js'},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:['.tsx','.ts','.mjs','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react:reactRoot,'react-dom':reactDomRoot,'next/link$':link,'next/navigation$':navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));let mode='ready',serial=0,postCount=0,hold=[];
 const reply=(route,status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 await page.route('https://clinical-heading.fixture/**',async route=>{const request=route.request(),url=new URL(request.url());if(url.pathname==='/'){await route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'});return;}if(request.method()!=='GET'){postCount++;await reply(route,403,{error:'synthetic_writes_disabled'});return;}const snapshot=mode;if(snapshot==='loading')await new Promise(resolve=>hold.push(resolve));if(['401','403','503'].includes(snapshot)){await reply(route,Number(snapshot),{error:snapshot==='401'?'authentication_required':snapshot==='403'?'permission_denied':'module_not_authorized'});return;}
  if(url.pathname.includes('/M14/')){await reply(route,200,url.pathname.endsWith('/status')?{}:url.pathname.endsWith('/facility-settings')?{settings:[],canEdit:false}:[]);return;}
  if(url.pathname.includes('/api/blood-bank/')){await reply(route,200,url.pathname.endsWith('/policy')?{storageLocations:0,screeningRules:0,compatibilityRules:0}:[]);return;}
  if(url.pathname.includes('/api/referrals/')){await reply(route,200,{items:[]});return;}
  if(url.pathname.includes('/api/specialty/')){await reply(route,200,url.pathname.endsWith('/config')?{packages:[],pathways:[],closureReasons:[]}:[]);return;}
  await reply(route,404,{error:'synthetic_fixture_route_missing'});
 });// The working screens stand behind the drawn registers, one step away (DrawnOrClassic).
 await page.goto('https://clinical-heading.fixture/?classic=1');await page.addScriptTag({content:await readFile(path.join(temporary,'bundle.js'),'utf8')});const descriptors=await page.evaluate(()=>window.__descriptors);
 // The theatre pages carry the title of their drawing where one is drawn, else the name of the catalogue; the catalogue name stays the accessible name.
 const drawnTitles=Object.fromEntries([...(await readFile(path.join(root,'apps/web/components/surgery-and-theatre/M14Workbench.tsx'),'utf8')).matchAll(/"(M14-S\d{2})":\{icon:\w+,en:\["([^"]+)","[^"]*"\],fr:\["([^"]+)"/g)].map(m=>[m[1],{en:m[2],fr:m[3]}]));
 assert.ok(Object.keys(drawnTitles).length>0);
 const firstStep=d=>d.kind==='package'&&d.stage==='ASSESSMENT',titleOf=d=>drawnTitles[d.id]??(firstStep(d)?{en:'Specialty assessment',fr:'Évaluation spécialisée'}:d);
 assert.equal(descriptors.filter(d=>d.kind==='m17').length,4);assert.equal(descriptors.filter(d=>d.kind==='package').length,24);
 const show=async(descriptor,language,state)=>{for(const release of hold.splice(0))release();mode=state;await page.evaluate(({descriptor,language,serial})=>{window.__language(language);window.__show({...descriptor,serial});},{descriptor,language,serial:++serial});await page.locator('[data-fixture-instance="'+serial+'"]').waitFor();};
 if(process.argv.includes('--probe-m14')){const observed=[];for(const descriptor of descriptors.filter(d=>d.kind==='m14')){await show(descriptor,'en','ready');await page.locator('[data-real-screen-id="'+descriptor.id+'"]').waitFor();observed.push({screen:descriptor.id,h1:await page.locator('h1').count()});}console.log(JSON.stringify({before:observed}));assert.equal(observed.reduce((n,x)=>n+x.h1,0),6,'M14 has no workstation h1 on its existing authorized views');}
 else{
  for(const descriptor of descriptors)for(const language of ['en','fr'])for(const state of descriptor.kind==='m14'?['loading','ready','401','403','503']:['ready','403']){
   await page.setViewportSize({width:language==='en'?320:1440,height:1000});await show(descriptor,language,state);const expectedPhase=descriptor.kind==='m14'?{loading:'loading',ready:'ready','401':'unauth','403':'forbidden','503':'unavailable'}[state]:state==='ready'?'ready':'forbidden';await page.locator('[data-workstation-state="'+expectedPhase+'"]').waitFor();
   if(state!=='ready')assert.equal(await page.locator('form').count(),0);assert.equal(await page.getByText('Medicuria',{exact:true}).count(),0,'the persistent shell owns the brand');assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('h1').textContent(),titleOf(descriptor)[language]);
   // A clinic's first step carries the words of the menu; the clinic itself stands right under it.
   if(firstStep(descriptor))assert.equal(await page.locator('h2').first().textContent(),descriptor[language]);assert.equal((await page.locator('h1').innerText()).match(/M[0-9]{2}-(?:P[0-9]{2}-)?S[0-9]{2}/),null);
   if(descriptor.kind==='m14'){assert.equal(await page.locator('[data-real-screen-id="'+descriptor.id+'"]').count(),1);if(state==='ready')for(const submit of await page.locator('button[type="submit"]').all())assert.equal(await submit.isDisabled(),true);}
   else{assert.equal((await page.locator('[data-screen-id]').allInnerTexts()).join(' ').match(/M[0-9]{2}/),null);
    if(descriptor.kind==='m15'&&state==='ready')assert.equal(await page.getByRole('note').count()>0,true,'what is not set up yet is said');if(descriptor.kind!=='package')assert.equal(await page.locator('nav a').count(),0,'the sidebar owns navigation between the screens of a module');
   }
   assertionGroups++;
  }
  for(const release of hold.splice(0))release();assert.equal(postCount,0);assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'actual_React_StrictMode_Chrome_clinical_presentation_only',m14Tasks:6,m15Tasks:6,m16Tasks:5,m17GenericTasks:4,m17PackageTasks:24,assertionGroups,syntheticPOSTs:postCount,liveClinicalAcceptance:false}));
 }
 await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
