// Isolated real React/Chrome presentation fixture. No patient account, cookie or live API.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {createServer} from 'node:http';import {once} from 'node:events';import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react'),webpack=require('next/dist/compiled/webpack/webpack').webpack,pw=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core'),root=process.cwd(),temp=await mkdtemp(path.join(tmpdir(),'medicuria-portal-ui-'));let server,browser;let groups=0;
const css=await readFile('apps/web/components/patient-portal/portal-entry.module.css','utf8');
function loadServerComponent(file) {
 const from=createRequire(file), loaded={exports:{}};
 const compiled=ts.transpileModule(readFileSync(file,"utf8"),{
  fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}
 }).outputText;
 const resolve=id=>{
  if(id==="next/link")return ({children,...props})=>React.createElement("a",props,children);
  if(id.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>key})};
  if(id.startsWith(".")&&!path.extname(id))return loadServerComponent(path.resolve(path.dirname(file),id+".ts"));
  return from(id);
 };
 new Function("require","module","exports",compiled)(resolve,loaded,loaded.exports);
 return loaded.exports;
}
const PortalEntry=loadServerComponent(path.join(root,"apps/web/app/portal/page.tsx")).default;
async function front(lang){
 return renderToStaticMarkup(await PortalEntry({searchParams:Promise.resolve({lang})}));
}
try{const loader=path.join(temp,'loader.cjs'),style=path.join(temp,'style.cjs'),entry=path.join(temp,'entry.tsx');await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=function(s){return ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;}`);await writeFile(style,`module.exports=function(s){const names=[...s.matchAll(/\\.([A-Za-z][\\w-]*)/g)].map(x=>x[1]);return 'const s=document.createElement("style");s.textContent='+JSON.stringify(s)+';document.head.appendChild(s);export default '+JSON.stringify(Object.fromEntries(names.map(n=>[n,n])))+';';}`);await writeFile(entry,`import React from 'react';import {createRoot} from 'react-dom/client';import {PatientPortal} from ${JSON.stringify(path.join(root,'apps/web/components/patient-portal/PatientPortal.tsx'))};createRoot(document.getElementById('root')).render(<React.StrictMode><PatientPortal initialLocale={new URLSearchParams(location.search).get('lang')==='fr'?'fr':'en'}/></React.StrictMode>);`);
await new Promise((ok,bad)=>webpack({mode:'development',entry,output:{path:temp,filename:'bundle.js'},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:style}]},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules']},devtool:false,performance:{hints:false}},(e,s)=>e||s.hasErrors()?bad(e||new Error(s.toString({all:false,errors:true}))):ok()));
server=createServer(async(req,res)=>{const u=new URL(req.url,'http://fixture');if(u.pathname==='/bundle.js'){res.setHeader('content-type','application/javascript');res.end(await readFile(path.join(temp,'bundle.js')));return;}if(u.pathname.startsWith('/api/')){res.setHeader('content-type','application/json');res.end(JSON.stringify(u.pathname.endsWith('/home')?{subject:null,sections:{MANAGE_APPOINTMENTS:{allowed:true,count:0},SEND_MESSAGES:{allowed:true,count:0},VIEW_RECORD:{allowed:true,count:0}}}:[]));return;}res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font-family:Arial}'+css+'</style>'+(u.pathname==='/portal'?await front(u.searchParams.get('lang')):'<main class="page"><script>window.process={env:{}}</script><div id="root"></div></main><script src="/bundle.js"></script>'));});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;browser=await pw.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});const page=await browser.newPage();page.on('pageerror',e=>{throw e;});
for(const width of [320,1440])for(const lang of ['en','fr']){await page.setViewportSize({width,height:950});await page.goto(origin+'/portal?lang='+lang);assert.equal(await page.locator('main').getAttribute('lang'),lang);assert.equal(await page.locator('a[href="/portal/patient?lang='+lang+'"]').count(),1);assert.equal(await page.locator('a[href="/portal/documents?lang='+lang+'"]').count(),1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.equal(await page.locator('main').evaluate(e=>getComputedStyle(e).fontSize),'16px');groups++;await page.goto(origin+'/portal/patient?lang='+lang);
 // The drawn portal: twelve menu buttons beside the page; under 768 px a bottom bar (first page, record, Menu) opens the same menu.
 const narrow=width<768,home=page.locator(narrow?'#mbar':'#side').getByRole('button',{name:lang==='fr'?'Mon travail':'My work',exact:true});await home.waitFor();
 assert.equal(await home.getAttribute('aria-current'),'page');assert.equal(await page.locator('#side button').count(),12);assert.equal(await page.locator('#mbar button').count(),3);
 assert.equal(await page.locator('header[data-module="M18"]').getAttribute('data-screen'),'S01');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(narrow)await page.locator('#mbar button[aria-expanded]').click();
 await page.locator('#side').getByRole('button',{name:lang==='fr'?'Prendre rendez-vous':'Book an appointment',exact:true}).click();
 await page.locator('header[data-screen="S03"]').waitFor();await page.locator('#main input').first().waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));groups++;}console.log(JSON.stringify({groups,widths:[320,1440],locales:['en','fr'],scope:'isolated_real_react_chrome_presentation',livePatientIntegration:false}));}finally{await browser?.close();server?.close();await rm(temp,{recursive:true,force:true});}
