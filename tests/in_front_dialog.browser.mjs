// InFrontDialog in a real browser (owner complaint 2026-12-09: forms must open in front, not below).
// Bundles the real kit component into a page with a sticky top bar, then checks at 1440, 768 and 375 px, EN and FR:
// the dialog opens in the top layer with focus inside; the page behind is inert; Tab stays inside; Escape closes a clean
// dialog and focus returns to the trigger; typed input makes Escape ask (inline, Keep editing focused); the dialog sits
// below the top bar on larger screens and fills the screen on a phone with 48px controls; no horizontal overflow.
// Screenshots go to MEDICURIA_UI_ARTIFACT_DIR (or a temporary folder).
// MEDICURIA_IN_FRONT_BUNDLE_ONLY=<dir> writes the page (index.html + bundle.js) there and stops, for a manual look without Playwright.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-in-front-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const PAGE='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>InFrontDialog</title></head><body style="margin:0"><div id="root"></div><script src="bundle.js"></script></body></html>';

const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),entry=path.join(temporary,"entry.tsx");
await writeFile(loader,'const ts=require('+JSON.stringify(require.resolve("typescript"))+');module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;};');
// CSS modules: class names stay readable and are scoped by a prefix, as Next does.
await writeFile(css,`module.exports=function(source){
 const local=this.resourcePath.endsWith(".module.css");
 let text=source;const names={};
 if(local){
  text=text.replace(/:global\\(([^)]*)\\)/g,"\\u0000$1\\u0000");
  text=text.replace(/\\.([A-Za-z_][\\w-]*)/g,(m,n)=>{names[n]="ifd_"+n;return "."+names[n];});
  text=text.replace(/\\u0000([^\\u0000]*)\\u0000/g,"$1");
 }
 return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default new Proxy("+JSON.stringify(names)+",{get:(o,k)=>o[k]??String(k)});";
};`);
await writeFile(entry,[
 'import React,{useState} from "react";import{createRoot}from"react-dom/client";',
 'import '+JSON.stringify(path.join(root,"apps/web/app/globals.css"))+';',
 'import{InFrontDialog,InFrontDisclosure,useInFrontClose}from '+JSON.stringify(path.join(root,"apps/web/components/dashboards/kit/InFrontDialog.tsx"))+';',
 'import{ConfirmDialog}from '+JSON.stringify(path.join(root,"apps/web/components/dashboards/kit/Controls.tsx"))+';',
 'const q=new URLSearchParams(location.search);const lang=q.get("lang")==="fr"?"fr":"en";',
 'function Form(){const {close}=useInFrontClose();const [asking,setAsking]=useState(false);const [answer,setAnswer]=useState("");return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();close();}}>',
 ' <button type="button" data-ask onClick={()=>setAsking(true)}>Ask</button><output data-answer>{answer}</output>',
 ' <ConfirmDialog open={asking} lang={lang} title="Send" message="Send this draft?" confirmLabel="Send now" onConfirm={()=>{setAsking(false);setAnswer("yes");}} onCancel={()=>{setAsking(false);setAnswer("no");}}/>',
 ' <label>{lang==="fr"?"Titre":"Title"}<input name="title" data-first type="text"/></label>',
 ' <label>{lang==="fr"?"Note":"Note"}<textarea name="note" rows={30}/></label>',
 ' <button type="submit" className="button-primary" data-save>{lang==="fr"?"Enregistrer":"Save"}</button></form>;}',
 'function Host(){const [open,setOpen]=useState(false);return <><button type="button" data-open-host onClick={()=>setOpen(true)}>Open drawer</button>',
 ' <InFrontDialog host open={open} onClose={()=>setOpen(false)} title="Drawer" lang={lang}>{({requestClose,bar})=><div data-host-backdrop style={{position:"fixed",inset:0,background:"var(--overlay)"}} onClick={e=>{if(e.target===e.currentTarget)requestClose("backdrop");}}>',
 '  <aside data-host-panel aria-label="Drawer" style={{position:"absolute",right:0,top:0,bottom:0,width:360,background:"var(--surface)"}}><input data-host-field/><button type="button" data-host-close onClick={()=>requestClose("close")}>Close drawer</button>{bar}</aside></div>}</InFrontDialog></>;}',
 // The caller takes the whole dialog away instead of setting open to false (the switches of the control panel).
 'function Gone(){const [open,setOpen]=useState(false);return <><button type="button" data-open-gone onClick={()=>setOpen(true)}>Open and take away</button>{open&&<InFrontDialog open onClose={()=>setOpen(false)} title="Taken away" lang={lang}><input data-gone-field/></InFrontDialog>}</>;}',
 'function App(){const [clicks,setClicks]=useState(0);return <>',
 ' <header data-shell-header style={{position:"sticky",top:0,height:64,background:"var(--surface)",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",padding:"0 24px",zIndex:40}}>Medicuria</header>',
 ' <main lang={lang} style={{padding:24,["--nav-top" as string]:"64px"} as React.CSSProperties}><h1>{lang==="fr"?"Page de test":"Test page"}</h1>',
 '  <button type="button" data-behind onClick={()=>setClicks(n=>n+1)}>{lang==="fr"?"Bouton derrière":"Button behind"} {clicks}</button>',
 '  <InFrontDisclosure label={lang==="fr"?"Nouveau brouillon":"New draft"} title={lang==="fr"?"Nouveau brouillon avec un titre assez long pour passer à la ligne sur un téléphone":"New draft with a title long enough to wrap on a phone"} lang={lang} patient={{name:"SYNTHETIC Patient A",detail:"Ward A · Bed 4"}}><Form/></InFrontDisclosure>',
 '  <Host/><Gone/><div style={{height:2000}}/></main></>;}',
 'document.documentElement.style.setProperty("--nav-top","64px");',
 'createRoot(document.getElementById("root")).render(<App/>);',
].join("\n"));
await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
 resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot}},devtool:false,performance:{hints:false}},
 (error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");

if(process.env.MEDICURIA_IN_FRONT_BUNDLE_ONLY){
 const out=process.env.MEDICURIA_IN_FRONT_BUNDLE_ONLY;
 await mkdir(out,{recursive:true});
 await writeFile(path.join(out,"index.html"),PAGE);await writeFile(path.join(out,"bundle.js"),bundle);
 await rm(temporary,{recursive:true,force:true});
 console.log("wrote "+out);
 process.exit(0);
}

const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const shots=process.env.MEDICURIA_UI_ARTIFACT_DIR?path.join(process.env.MEDICURIA_UI_ARTIFACT_DIR,"in-front-dialog"):path.join(temporary,"shots");
await mkdir(shots,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
let checks=0;
try{
 const context=await browser.newContext({locale:"en-GB"});
 const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.route("https://in-front.fixture/**",route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith("bundle.js"))return route.fulfill({contentType:"text/javascript",body:bundle});
  return route.fulfill({contentType:"text/html",body:PAGE});
 });
 for(const lang of ["en","fr"])for(const [width,height] of [[1440,900],[768,1024],[375,812]]){
  await page.setViewportSize({width,height});
  await page.goto("https://in-front.fixture/?lang="+lang);
  const trigger=page.locator("button[aria-haspopup=dialog][aria-expanded]");
  await trigger.focus();await page.keyboard.press("Enter");
  const dialog=page.locator("dialog[data-in-front][open]");
  await dialog.waitFor();
  assert.ok(await dialog.evaluate(d=>d.matches(":modal")),"opened with showModal");
  assert.ok(await page.evaluate(()=>document.activeElement?.matches("[data-first]")),"focus starts in the first field");
  // The page behind is inert: a click there does nothing. On a phone the dialog covers the whole page, so there is nothing to press.
  if(width>600)await page.locator("[data-behind]").click({force:true,timeout:2000}).catch(()=>{});
  assert.match(await page.locator("[data-behind]").innerText(),/ 0$/,"page behind stays inert");
  // That press landed beside the dialog, which closes an untouched one: open it again.
  if(!await dialog.count()){await trigger.focus();await page.keyboard.press("Enter");await dialog.waitFor();}
  // Tab stays inside.
  for(let i=0;i<8;i++){await page.keyboard.press("Tab");assert.ok(await page.evaluate(()=>!!document.activeElement?.closest("dialog[open]")),"Tab stays in the dialog");}
  const box=await dialog.boundingBox();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"no horizontal overflow");
  if(width<=600){
   assert.ok(Math.abs(box.width-width)<=1&&Math.abs(box.height-height)<=1,"full screen on a phone");
   const close=await page.locator("dialog[open] header button").boundingBox();
   assert.ok(close.width>=48&&close.height>=48,"48px close button on a phone");
  }else{
   assert.ok(box.y>=64,"sits below the top bar");
   assert.ok(box.y+box.height<=height,"fits the viewport");
  }
  // The header stays visible while the body scrolls.
  await page.locator("dialog[open] textarea").evaluate(t=>t.closest("div").scrollTop=10000);
  const head=await page.locator("dialog[open] header").boundingBox();
  assert.ok(head.y>=box.y-1&&head.y<box.y+80,"header pinned");
  await page.screenshot({path:path.join(shots,`open-${lang}-${width}.png`)});
  // Clean dialog: Escape closes and focus returns to the trigger.
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"detached"}).catch(()=>{});
  assert.equal(await page.locator("dialog[data-in-front][open]").count(),0,"Escape closed the clean dialog");
  assert.ok(await trigger.evaluate(b=>b===document.activeElement),"focus returned to the trigger");
  // Taken away while open: the focus is back on the trigger too, not lost at the top of the page.
  const gone=page.locator("[data-open-gone]");await gone.focus();await page.keyboard.press("Enter");await page.locator("[data-gone-field]").waitFor();await page.keyboard.press("Escape");
  await page.locator("[data-gone-field]").waitFor({state:"detached"});assert.ok(await gone.evaluate(b=>b===document.activeElement),"focus returned to the trigger of a dialog that was taken away");
  // Typed input: Escape asks first.
  await trigger.click();await page.locator("dialog[open] [data-first]").fill("draft");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("dialog[data-in-front][open]").count(),1,"unsaved input is not lost");
  assert.ok(await page.evaluate(()=>document.activeElement?.closest("[role=group]")!==null&&document.activeElement?.className.includes("button-secondary")),"Keep editing has focus");
  await page.screenshot({path:path.join(shots,`ask-${lang}-${width}.png`)});
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("dialog[open] [role=alert]").count(),0,"second Escape keeps editing");
  await page.locator("dialog[open] header button").click();
  await page.locator("dialog[open] .button-danger").click();
  assert.equal(await page.locator("dialog[data-in-front][open]").count(),0,"Discard closes");
  checks++;
 }
 // A confirmation asked inside the dialog is its inline bar: no second modal stacks on it.
 await page.setViewportSize({width:1440,height:900});await page.goto("https://in-front.fixture/?lang=en");
 await page.locator("button[aria-haspopup=dialog][aria-expanded]").click();await page.locator("dialog[open] [data-ask]").click();
 await page.locator("dialog[open] [data-in-front-question]").waitFor();
 assert.equal(await page.evaluate(()=>document.querySelectorAll("dialog:modal").length),1,"one modal only");
 await page.keyboard.press("Escape");assert.equal(await page.locator("[data-answer]").innerText(),"no","Escape answers no and keeps the dialog");
 assert.equal(await page.locator("dialog[data-in-front][open]").count(),1);
 await page.locator("dialog[open] [data-ask]").click();await page.locator("dialog[open] [data-in-front-question] .button-primary").click();
 assert.equal(await page.locator("[data-answer]").innerText(),"yes");
 await page.locator("dialog[open] header button").click();
 // Host mode (the owner's consultation drawer): the caller's own panel, made modal; the backdrop and close go through the guard.
 await page.locator("[data-open-host]").click();
 const host=page.locator("dialog[data-in-front][open]");await host.waitFor();
 assert.ok(await host.evaluate(d=>d.matches(":modal")&&getComputedStyle(d).backgroundColor==="rgba(0, 0, 0, 0)"),"modal, with no look of its own");
 assert.ok(await page.evaluate(()=>document.activeElement?.matches("[data-host-field]")),"focus in the drawer's first field");
 await page.locator("[data-behind]").click({force:true,timeout:2000}).catch(()=>{});
 assert.match(await page.locator("[data-behind]").innerText(),/ 0$/,"page behind the drawer is inert");
 // That press landed on the backdrop, which closes an untouched drawer: open it again.
 if(!await host.count()){await page.locator("[data-open-host]").click();await host.waitFor();}
 await page.locator("[data-host-field]").fill("typed");await page.keyboard.press("Escape");
 assert.equal(await page.locator("dialog[open] [role=alert]").count(),1,"the drawer asks before losing input");
 await page.locator("dialog[open] .button-danger").click();
 assert.equal(await page.locator("dialog[data-in-front][open]").count(),0,"Discard closes the drawer");
 assert.ok(await page.evaluate(()=>document.activeElement?.matches("[data-open-host]")),"focus back on the drawer's opener");
 await page.locator("[data-open-host]").click();await page.locator("[data-host-backdrop]").click({position:{x:10,y:300}});
 assert.equal(await page.locator("dialog[data-in-front][open]").count(),0,"a clean drawer closes from its backdrop");
 checks++;
 assert.deepEqual(errors,[],"no page errors");
 console.log(`InFrontDialog browser: ${checks} viewport/language checks passed. Screenshots: ${shots}`);
}finally{
 await browser.close();
 if(!process.env.MEDICURIA_UI_ARTIFACT_DIR)await rm(temporary,{recursive:true,force:true});
}
