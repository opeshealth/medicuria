/* Actual shared UI components, production styles and offline font assets; synthetic data only. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {trackedStylesheets} from './tracked_stylesheets.mjs';
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core'),webpack=require('next/dist/compiled/webpack/webpack').webpack;
const dir=await mkdtemp(path.join(tmpdir(),'medicuria-uiux-')),at=name=>path.join(dir,name),web=name=>JSON.stringify(path.join(root,'apps/web',name));
const react=path.dirname(require.resolve('react/package.json')),reactDom=path.dirname(require.resolve('react-dom/package.json'));
let browser,assertions=0;const errors=[];function check(value,message){assert.ok(value,message);assertions++;}
try{
 await writeFile(at('ts.cjs'),`const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=function(s){return ts.transpileModule(s,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(at('css.cjs'),`module.exports=function(source){const module=this.resourcePath.endsWith('.module.css'),scope=module?this.resourcePath.replace(/[^a-zA-Z]/g,'')+'_':'';const text=module?source.replace(/:global\\(([^)]+)\\)/g,'$1').replace(/\\.([A-Za-z_][\\w-]*)/g,(_,key)=>'.'+scope+key):source;return 'const style=document.createElement("style");style.textContent='+JSON.stringify(text)+';document.head.append(style);export default new Proxy({},{get:(_,key)=>'+JSON.stringify(scope)+'+String(key)});';};`);
 await writeFile(at('link.cjs'),`const R=require(${JSON.stringify(react)});module.exports=({children,prefetch,...p})=>R.createElement('a',p,children);`);
 await writeFile(at('navigation.cjs'),"exports.usePathname=()=>'/';exports.useSearchParams=()=>new URLSearchParams();exports.useRouter=()=>({});");
 await writeFile(at('entry.tsx'),`import ${web('app/globals.css')};import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {Panel,TileList,StatTile,WorklistTable} from ${web('components/dashboards/kit/Kit.tsx')};
 import {FormSection,Field,FormActions} from ${web('components/dashboards/kit/Form.tsx')};
 import {Confirm} from ${web('components/billing-and-cashier/ui.tsx')};
 function Fixture(){const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);window.__busy=setBusy;return <main style={{padding:16,maxWidth:1200,margin:'auto'}}>
 <h1>Consultations — références synthétiques</h1><p><em>Une interface lisible et accessible</em></p>
 <TileList><StatTile label='Consultations en attente de prise en charge' value={18} hint='Dernière lecture réussie à 08:15' href='#queue' linkLabel='Ouvrir la file de consultations'/></TileList>
 <Panel title='Patients synthétiques' id='queue'><WorklistTable clinical caption='Liste des patients synthétiques' columns={[{key:'name',label:'Patient',render:r=>r.name},{key:'value',label:'Résultat',render:r=>r.value}]} rows={[{id:'one',name:'SYNTHETIC PATIENT',value:'123 unités — synthétique'}]} rowKey={r=>r.id}/></Panel>
 <form onSubmit={e=>{e.preventDefault();setBusy(true)}}><div id='narrow' style={{maxWidth:520}}><FormSection legend='Informations complémentaires' columns={2}><Field label='Référence' lang='fr' required hint='Utilisez la référence fournie' error='Vérifiez cette référence'><input defaultValue='SYNTHETIC'/></Field><Field label='Description' lang='fr'><input defaultValue='SYNTHETIC DESCRIPTION'/></Field><Field label='Contact' lang='fr'><input defaultValue='SYNTHETIC CONTACT'/></Field><Field label='Commentaire' lang='fr'><input defaultValue='SYNTHETIC COMMENT'/></Field></FormSection></div>
 <FormActions primary='Enregistrer les informations' busyLabel='Enregistrement en cours' busy={busy} secondary={<button type='button' className='button-secondary'>Annuler les modifications</button>}/></form>
 <button id='open' type='button' onClick={()=>setOpen(true)}>Review synthetic payment</button>
 <Confirm open={open} title='Review synthetic payment' body='Confirm the selected synthetic record and amount.' confirmLabel='Record synthetic payment' danger onCancel={()=>setOpen(false)} onConfirm={()=>{window.__commits=(window.__commits||0)+1;setOpen(false)}}><p>{'Long synthetic explanation. '.repeat(80)}</p></Confirm>
 </main>};createRoot(document.getElementById('root')).render(<Fixture/>);`);
 await new Promise((resolve,reject)=>webpack({mode:'development',entry:at('entry.tsx'),output:{path:dir,filename:'bundle.js'},module:{rules:[{test:/\.tsx?$/,use:at('ts.cjs')},{test:/\.css$/,use:at('css.cjs')}]},resolve:{extensions:['.tsx','.ts','.mjs','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{react,'react-dom':reactDom,'next/link$':at('link.cjs'),'next/navigation$':at('navigation.cjs')}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(e,s)=>e||s.hasErrors()?reject(e||Error(s.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
 const context=await browser.newContext(),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 const sheets=await trackedStylesheets(root,page),fontRequests=[];
 page.on('response',r=>{if(r.url().endsWith('.woff2'))fontRequests.push({url:r.url(),status:r.status()})});
 await page.route('https://fixture.invalid/**',async route=>{if(await sheets.serve(route,new URL(route.request().url())))return;await route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body><div id="root"></div></body></html>'});});
 await page.goto('https://fixture.invalid/');await page.addScriptTag({content:await readFile(at('bundle.js'),'utf8')});await page.getByRole('heading',{level:1}).waitFor();await page.evaluate(()=>document.fonts.ready);
 check(await page.evaluate(()=>[...document.fonts].filter(f=>f.family==='Inter').every(f=>f.status==='loaded')),'normal and italic Inter load');
 check(fontRequests.length===2&&fontRequests.every(r=>r.status===200&&new URL(r.url).origin==='https://fixture.invalid'),'fonts are served locally');
 for(const width of [320,360,390,412,768,1024,1280,1440,1920]){
  await page.setViewportSize({width,height:900});
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}: no page overflow`);
  const link=page.getByRole('link',{name:'Ouvrir la file de consultations'}),label=page.getByRole('heading',{name:'Consultations en attente de prise en charge'});
  const lb=await link.boundingBox(),hb=await label.boundingBox();
  check(lb.y>=hb.y+hb.height,`${width}: explicit card action follows information`);
  check(lb.height>=(width<768?48:44),`${width}: card action target`);
  check(await link.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=14),`${width}: card action label is visible`);
  await label.click();check(new URL(page.url()).hash==='',`${width}: card content does not navigate`);
  const primary=page.getByRole('button',{name:'Enregistrer les informations'}),secondary=page.getByRole('button',{name:'Annuler les modifications'});
  check(await primary.evaluate(e=>e===e.parentElement.firstElementChild),`${width}: primary first DOM`);
  const pb=await primary.boundingBox(),sb=await secondary.boundingBox();check(pb.y<=sb.y,`${width}: primary first visually`);
  await primary.focus();await page.keyboard.press('Tab');check(await secondary.evaluate(e=>e===document.activeElement),`${width}: keyboard matches reading order`);
  const first=page.getByLabel('Référence',{exact:false}),second=page.getByLabel('Description',{exact:true});
  const fb=await first.boundingBox(),nb=await second.boundingBox();check(nb.y>fb.y+fb.height,`${width}: narrow container stacks fields at desktop too`);
  await first.focus();const style=await first.evaluate(e=>({outline:getComputedStyle(e).outlineColor,border:getComputedStyle(e).borderColor,size:getComputedStyle(e).fontSize}));
  check(style.outline==='rgb(22, 100, 212)'&&style.border==='rgb(180, 35, 24)'&&parseFloat(style.size)>=16,`${width}: invalid and focus remain independent`);
  check(await page.getByRole('table',{name:'Liste des patients synthétiques'}).count()===1&&await page.getByRole('columnheader').count()===2&&await page.getByRole('cell').count()===2,`${width}: table semantics survive stacking`);
  check(await page.getByRole('cell').evaluateAll(es=>es.every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)),`${width}: full-size clinical values`);
 }
 await page.setViewportSize({width:1440,height:900});await page.locator('#narrow').evaluate(e=>e.style.maxWidth='none');
 const boxes=await page.locator('#narrow input').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width}}));
 // Desktop widths (docs/spec/styling.md, 28 Dec 2026): on a wide page the fields stand in as many readable columns as fit. The fixture page is
 // 1200px wide, so three columns of --field-min (300px) and their gaps fit and the fourth field starts the next row, under the first.
 const row=boxes.filter(b=>Math.abs(b.y-boxes[0].y)<1),inner=await page.locator('.form-section').evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {left:r.left+parseFloat(s.borderLeftWidth)+parseFloat(s.paddingLeft),right:r.right-parseFloat(s.borderRightWidth)-parseFloat(s.paddingRight),gap:parseFloat(s.columnGap)||0,min:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--field-min'))}});
 const fit=Math.floor((inner.right-inner.left+inner.gap)/(inner.min+inner.gap));
 check(boxes.length===4&&fit>=2&&row.length===Math.min(4,fit)&&row.every((b,i)=>i===0||b.x>row[i-1].x)&&row.every(b=>Math.abs(b.width-row[0].width)<1)
  &&Math.abs(row[0].x-inner.left)<2&&Math.abs(row.at(-1).x+row.at(-1).width-inner.right)<2&&boxes.slice(row.length).every((b,i)=>b.y>boxes[0].y&&Math.abs(b.x-row[i].x)<1),'a wide form puts its fields in columns that fill the row');
 check(boxes.every(b=>b.width>=280&&b.width<=620),'wide form columns keep a readable width');
 check(await page.locator('.form-section').evaluate(e=>e.getBoundingClientRect().width>960),'a form section takes the width of its page on a desktop');
 await page.evaluate(()=>window.__busy(true));check(await page.getByRole('button',{name:'Enregistrement en cours'}).isDisabled(),'pending form cannot resubmit');
 for(const viewport of [{width:1440,height:900},{width:390,height:640},{width:320,height:320}]){
  await page.setViewportSize(viewport);const trigger=page.locator('#open');await trigger.click();const dialog=page.getByRole('dialog');await dialog.waitFor();
  check(await page.getByRole('button',{name:'Cancel',exact:true}).evaluate(e=>e===document.activeElement),'safe initial focus');
  for(let i=0;i<5;i++){await page.keyboard.press('Tab');check(await page.evaluate(()=>document.activeElement.closest('dialog')!==null),'focus stays in dialog');}
  const bounds=await dialog.boundingBox();check(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=viewport.width+1&&bounds.y+bounds.height<=viewport.height+1,'dialog fits viewport including short keyboard height');
  check(await dialog.evaluate(e=>e.scrollHeight>=e.clientHeight&&getComputedStyle(e).overflowY==='auto'),'long dialog is internally scrollable');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});check(await trigger.evaluate(e=>e===document.activeElement),'focus returns to initiating control');
  check(await page.evaluate(()=>!window.__commits),'Escape never confirms');
 }
 sheets.verify();assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'shared UI actual React/Chrome/offline fonts',assertions,nativeZoomTested:false}));await context.close();
}finally{await browser?.close();await rm(dir,{recursive:true,force:true});}
