/**
 * The page frame on tablets and at 200% zoom in a real browser: one menu button, readable text, usable by keyboard.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-shell-tablet-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const scenarios=[];let context,assertionGroups=0;
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,'const ts=require('+JSON.stringify(require.resolve("typescript"))+');module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};');
 // As in the application, a class name of a module file is its own ("shell_app-shell"): the .shell and .main of globals.css never lay out the frame.
 await writeFile(css,'module.exports=function(source){const own=this.resourcePath.endsWith(".module.css")?"_"+require("node:path").basename(this.resourcePath,".module.css"):"";const text=source.split(/(:global\\([^)]*\\))/).map(part=>part.startsWith(":global(")?part.slice(8,-1):part.replace(/\\.([A-Za-z_][\\w-]*)/g,(all,name)=>all+own)).join("");return "const style=document.createElement(\'style\');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)+"+JSON.stringify(own)+"});";};');
 await writeFile(link,'const React=require('+JSON.stringify(reactRoot)+');module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);if(event.defaultPrevented)return;event.preventDefault();if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;window.__route(props.href);}},children);});');
 await writeFile(navigation,'exports.usePathname=()=>location.pathname;exports.useSearchParams=()=>new URLSearchParams(location.search);exports.useRouter=()=>({refresh(){},push(){},replace(){},prefetch(){}});');
 await writeFile(entry,[
  'import React,{useState} from "react";import{createRoot}from"react-dom/client";',
  'import{AppShell}from '+JSON.stringify(path.join(root,"apps/web/components/app-shell/AppShell.tsx"))+';',
  'import{setShellLang}from '+JSON.stringify(path.join(root,"apps/web/lib/app-shell/lang-sync.ts"))+';',
  // The readable form token of a signed-in session: without it the header says that the sign-in has ended.
  'document.cookie="__Host-synq_ops_csrf=synthetic-session;Secure;Path=/";window.__lang=setShellLang;',
  'function Fixture(){',
  'const[route,setRoute]=useState(location.pathname);',
  'window.__route=href=>{history.pushState({},"",href);setRoute(href);window.dispatchEvent(new Event("medicuria:navigation-change"));};',
  'return <AppShell shell="workforce" state={{signedIn:true,identityReady:true,user:"Synthetic staff",facility:"Synthetic facility",statuses:{M01:"check",M04:"check",M05:"check",M06:"check",M09:"check",M10:"check",M11:"check",M12:"check",M13:"available",M19:"check",M20:"check",M28:"check"}}}><h1>Existing task</h1><button id="primary-action" style={{minHeight:44,padding:8}}>Existing primary action</button></AppShell>;',
  '}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);'
 ].join("\n"));
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js",publicPath:"/"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));

 const globalCss=await readFile(path.join(root,"apps/web/app/globals.css"),"utf8");
 const serve=route=>{
  const request=route.request();
  // The frame's own reads get no answer here; the only command it may send is the renewal of the sign-in.
  if(new URL(request.url()).pathname.startsWith("/api/")){assert.ok(request.method()==="GET"||request.postDataJSON()?.action==="renew","no domain writes in this fixture");return route.fulfill({status:503,contentType:"application/json",body:'{"error":"fixture_closed"}'});}
  return route.fulfill({contentType:"text/html",body:'<!doctype html><html><meta charset="utf-8"><style>.workstation-skip{position:absolute;left:-9999px;top:0;padding:12px;z-index:30}.workstation-skip:focus{left:12px;top:12px}</style><script>window.process={env:{}}</script><div id="root"></div></html>'});
 };
 // Chromium page zoom in disposable profiles; no CSS text-size or pinch emulation.
 // Empty partition key: https://chromium.googlesource.com/chromium/src/+/ee29dd0c3875d017f69f0be001756602b8b8f1e9/chrome/browser/ui/zoom/chrome_zoom_level_prefs.cc
 for(const zoom of [1,2]){
  const profile=path.join(temporary,"profile-"+zoom);await mkdir(path.join(profile,"Default"),{recursive:true});
  await writeFile(path.join(profile,"Default","Preferences"),JSON.stringify({partition:{default_zoom_level:{x:Math.log(zoom)/Math.log(1.2)}}}));
  context=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",viewport:null,locale:"en-US",args:["--window-size=1040,1000"]});
  const page=context.pages()[0],errors=[];page.on("pageerror",error=>errors.push(error.name+": "+error.message));
  await page.route("https://tablet-shell.fixture/**",serve);
  await page.goto("https://tablet-shell.fixture/workforce/clinical-notes/clinical-workspace");
  await page.addStyleTag({content:globalCss});await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
  const cdp=await context.newCDPSession(page),{windowId}=await cdp.send("Browser.getWindowForTarget");
  const setLayoutSize=async(width,height)=>{
   const border=await page.evaluate(()=>({x:outerWidth-innerWidth*devicePixelRatio,y:outerHeight-innerHeight*devicePixelRatio}));
   await cdp.send("Browser.setWindowBounds",{windowId,bounds:{width:Math.round(width*zoom+border.x),height:Math.round(height*zoom+border.y)}});
   await page.waitForFunction(({width,height})=>Math.abs(innerWidth-width)<=1&&Math.abs(innerHeight-height)<=1,{width,height});
  };
  // The Menu button on screen: in the phone bar at the foot up to 900px, in the header above that.
  const MENU='button[aria-controls="app-sidebar"]',menu=page.locator(MENU+":visible"),sidebar=page.locator("#app-sidebar"),links=sidebar.locator("nav a");
  const expanded=value=>page.waitForFunction(({MENU,value})=>[...document.querySelectorAll(MENU)].every(button=>button.getAttribute("aria-expanded")===value),{MENU,value});
  const menuFocused=()=>page.waitForFunction(MENU=>document.activeElement?.matches(MENU)&&document.activeElement.getClientRects().length>0,MENU);
  for(const nominalWidth of [768,1000])for(const language of ["en","fr"]){
   const width=nominalWidth/zoom,height=900/zoom,touch=width<768?48:44;
   await setLayoutSize(width,height);await page.evaluate(()=>window.__route("/workforce/clinical-notes/clinical-workspace"));
   await page.evaluate(language=>window.__lang(language),language);
   await page.locator('.shell_app-shell[lang="'+language+'"]').waitFor();
   await expanded("false");
   assert.equal(await menu.count(),1,"one Menu button at a time");
   const metrics=await page.evaluate(()=>({layoutWidth:innerWidth,layoutHeight:innerHeight,devicePixelRatio,visualScale:visualViewport.scale,baseFontSize:getComputedStyle(document.documentElement).fontSize}));
   assert.equal(metrics.devicePixelRatio,zoom,"native browser zoom is actually applied");
   assert.equal(metrics.visualScale,1,"this is not pinch/page-scale emulation");
   assert.equal(metrics.baseFontSize,"16px","native 200% zoom retains the 16 CSS px base");
   assert.ok(await menu.evaluate(e=>e.offsetHeight)>=touch,"the Menu button is "+touch+"px high at "+width+"px");
   assert.ok(await page.locator('header a[aria-label="Medicuria"]').evaluate(e=>e.offsetHeight)>=touch,"the way home is "+touch+"px high at "+width+"px");assertionGroups++;
   await menu.focus();await menu.press("Enter");
   await expanded("true");
   assert.equal(await links.first().evaluate(e=>e===document.activeElement),true);
   assert.deepEqual(await links.evaluateAll(all=>all.filter(e=>e.offsetHeight<48).map(e=>e.textContent)),[],"every line of the opened menu is 48px high");
   await links.last().focus();await page.keyboard.press("Tab");
   assert.equal(await links.first().evaluate(e=>e===document.activeElement),true,"tablet drawer contains keyboard traversal");
   await page.keyboard.press("Shift+Tab");assert.equal(await links.last().evaluate(e=>e===document.activeElement),true);
   assert.equal(await links.last().evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.bottom<=innerHeight+1&&r.top>=0&&(hit===e||e.contains(hit));}),true,"the last menu line scrolls into view, clear of the phone bar, at native 200% zoom");assertionGroups++;
   // Regression: entering desktop mode removes the old, now-invisible modal focus trap.
   await setLayoutSize(1440,height);
   await expanded("false");
   assert.equal(await menu.count(),0,"the menu itself is on screen on a desktop");
   await links.last().focus();await page.keyboard.press("Tab");
   assert.equal(await page.evaluate(()=>!!document.activeElement?.closest("#app-sidebar")),false,"desktop Tab leaves the menu");
   assert.equal(await page.locator("#primary-action").evaluate(e=>e===document.activeElement),true,"nothing stands between the menu and the page");assertionGroups++;
   const task=links.nth(2);await task.focus();await task.press("Enter");
   await page.waitForFunction(()=>document.activeElement?.id==="app-content");await page.keyboard.press("Tab");
   assert.equal(await page.locator("#primary-action").evaluate(e=>e===document.activeElement),true,"primary action follows content focus");assert.equal(await page.locator("#primary-action").evaluate(e=>{const r=e.getBoundingClientRect(),header=document.querySelector("header").getBoundingClientRect();return r.top>=header.bottom-1&&r.bottom<=innerHeight+1;}),true,"focused primary action is not hidden under the sticky header");assertionGroups++;
   // Reflow back to tablet never leaves focus on a rail that has just become hidden.
   await links.last().focus();await setLayoutSize(width,height);
   await menuFocused();assert.equal(await menu.getAttribute("aria-expanded"),"false");
   await menu.press("Enter");await expanded("true");
   await page.keyboard.press("Escape");await menuFocused();
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false);assertionGroups++;
   await setLayoutSize(1440,height);
   await page.waitForFunction(()=>document.activeElement===document.querySelector("#app-sidebar nav a"));
   await page.locator("#primary-action").focus();await setLayoutSize(width,height);
   assert.equal(await page.locator("#primary-action").evaluate(e=>e===document.activeElement),true,"reflow never steals visible content focus");assertionGroups++;
   scenarios.push({nominalWidthAt100Percent:nominalWidth,language,nativeZoomPercent:zoom*100,...metrics,overflow,drawerAndDesktopKeyboardPassed:true});
  }
  // A wide tablet (1024) has the menu on screen, without a Menu button.
  await setLayoutSize(1024,900/zoom);assert.equal(await menu.count(),0);assert.equal(await links.first().isVisible(),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assertionGroups++;
  assert.deepEqual(errors,[]);await context.close();context=null;
 }
 // WCAG 2.2 SC 2.4.1/2.4.7/2.4.11: a scrolled page never hides the workstation skip link or other focused content under the sticky header.
 context=await chromium.launchPersistentContext(path.join(temporary,"profile-focus"),{headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",viewport:{width:320,height:900},locale:"en-US"});
 const focusPage=context.pages()[0],focusResults=[];
 await focusPage.route("https://tablet-shell.fixture/**",serve);
 for(const width of [320,768,1280]){
  await focusPage.setViewportSize({width,height:900});
  await focusPage.goto("https://tablet-shell.fixture/workforce/clinical-notes/clinical-workspace");
  await focusPage.addStyleTag({content:globalCss});await focusPage.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
  await focusPage.locator("#primary-action").waitFor();
  // The same markup as a workstation: its own skip link, a long task, and a short nested scroll area.
  await focusPage.evaluate(()=>{
   const rows=(prefix,count)=>Array.from({length:count},(_,i)=>`<p><button id="${prefix}${i}">Action ${i}</button></p>`).join("");
   document.getElementById("app-content").innerHTML='<a class="workstation-skip" href="#content">Skip to content</a><main id="content" tabindex="-1"><h1 id="task">Task</h1>'+rows("row",30)+'<div id="nested" style="max-height:200px;overflow:auto">'+rows("nested",12)+'</div></main>';
  });
  const focused=()=>focusPage.evaluate(()=>{
   const e=document.activeElement,r=e.getBoundingClientRect(),header=document.querySelector("[data-shell-header]").getBoundingClientRect().bottom,nested=document.getElementById("nested"),box=nested.getBoundingClientRect(),style=getComputedStyle(e);
   const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   return {id:e.id||e.className,clear:r.top>=header-1&&r.bottom<=innerHeight+1&&(!nested.contains(e)||r.top>=box.top-1&&r.bottom<=box.bottom+1)&&(hit===e||e.contains(hit)),outline:style.outlineStyle!=="none"&&parseFloat(style.outlineWidth)>0};
  });
  // The header's height is measured by the shell after it has drawn: wait until the measured height and the drawn height agree.
  await focusPage.waitForFunction(()=>{
   const height=document.querySelector("[data-shell-header]").getBoundingClientRect().height,told=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-top")),same=window.__headerHeight===height;
   window.__headerHeight=height;return same&&(!told||Math.abs(told-height)<=1);
  },null,{polling:100});
  // Where things stand, for the message of a check that fails.
  const place=()=>focusPage.evaluate(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),h=document.querySelector("[data-shell-header]").getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   return JSON.stringify({link:[r.left,r.top,r.right,r.bottom],header:[h.top,h.bottom],over:hit?.outerHTML.slice(0,160),scrollY,padding:getComputedStyle(document.documentElement).scrollPaddingBlockStart});});
  // Shift+Tab back to the skip link from scroll positions that put it beside, partly under and fully under the header.
  for(const scroll of [0,60,120,180]){
   await focusPage.evaluate(y=>{document.getElementById("row0").focus({preventScroll:true});scrollTo(0,document.getElementById("app-content").getBoundingClientRect().top+scrollY-document.querySelector("[data-shell-header]").getBoundingClientRect().height+y);},scroll);
   await focusPage.keyboard.press("Shift+Tab");
   assert.deepEqual(await focused(),{id:"workstation-skip",clear:true,outline:true},`skip link is visible at ${width}px when scrolled ${scroll}px past the header: ${await place()}`);
  }
  // It reaches its destination, and the destination heading is not covered.
  await focusPage.keyboard.press("Enter");await focusPage.waitForFunction(()=>location.hash==="#content"&&document.activeElement?.id==="content");
  assert.equal(await focusPage.evaluate(()=>document.getElementById("task").getBoundingClientRect().top>=document.querySelector("[data-shell-header]").getBoundingClientRect().bottom),true,`skip destination is clear of the header at ${width}px`);
  // Every focused control stays clear in both directions, including inside the nested scroll area.
  for(const key of ["Tab","Shift+Tab"]){
   await focusPage.locator(key==="Tab"?"#row0":"#nested11").focus();
   for(let step=0;step<41;step++){await focusPage.keyboard.press(key);const state=await focused();assert.equal(state.clear,true,`${key} keeps ${state.id} visible at ${width}px`);}
  }
  // Using the header never moves the page being read.
  await focusPage.evaluate(()=>{document.querySelector("[data-shell-header] a").focus({preventScroll:true});scrollTo(0,700);});
  for(let step=0;step<2;step++)await focusPage.keyboard.press("Tab");
  assert.equal(await focusPage.evaluate(()=>!!document.activeElement.closest("[data-shell-header]")&&scrollY===700),true,`header focus keeps the reading position at ${width}px`);
  assertionGroups++;focusResults.push(width);
 }
 await context.close();context=null;
 console.log(JSON.stringify({assertionGroups,scenarios,unobscuredFocusWidths:focusResults,clinicalWrites:0,liveHospitalIntegration:false}));
}finally{
 await context?.close();
 if(!temporary.startsWith(path.join(tmpdir(),"medicuria-shell-tablet-")))throw Error("unsafe_fixture_path");
 await rm(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
