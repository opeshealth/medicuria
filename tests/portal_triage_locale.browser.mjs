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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-portal-locale-"));
const source=path.join(root,"apps/web/components/StructuredRecord.tsx"),reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),cssLoader=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(cssLoader,'module.exports=function(){return "export default new Proxy({},{get:(_,key)=>String(key)});";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({onClick,...props}){return React.createElement("a",{...props,onClick:event=>{onClick?.(event);if(!event.defaultPrevented&&props.href?.startsWith("/workforce/pharmacy/")){event.preventDefault();window.__navigate(props.href);}}});};`);
 await writeFile(entry,`
   import React from "react";
   import {createRoot} from "react-dom/client";
   import {PatientPortalEntry} from ${JSON.stringify(path.join(root,"apps/web/components/patient-portal/PatientPortalEntry.tsx"))};
   import Triage from ${JSON.stringify(path.join(root,"apps/web/app/workforce/clinical/TriageReassessmentReview.tsx"))};
   import {LoginLanguagePreference} from ${JSON.stringify(path.join(root,"apps/web/app/login/LoginLanguagePreference.ts"))};
   import {setShellLang} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/lang-sync.ts"))};
   const root=createRoot(document.getElementById("root"));
   window.lang=setShellLang;
   window.mount=(present=false,screen="S01",triage=false)=>root.render(
     <React.StrictMode>{triage?<Triage/>:<PatientPortalEntry locale="en" configured={true} present={present} initial={screen}/>}</React.StrictMode>
   );
   window.mountLogin=(language,explicit)=>root.render(
     <React.StrictMode><LoginLanguagePreference language={language} explicit={explicit}/></React.StrictMode>
   );
 `);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:cssLoader}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext();const page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));page.on("dialog",dialog=>dialog.accept());
 const answer=(route,code,value)=>route.fulfill({status:code,contentType:"application/json",body:JSON.stringify(value)});


 await page.route("https://fixture.invalid/**",async route=>{const u=new URL(route.request().url());if(u.pathname.startsWith("/api/")){assert.equal(route.request().method(),"GET");await answer(route,200,u.pathname.endsWith("/home")?{subject:null,sections:{}}:u.pathname.includes("/registry/")?{items:[]}:[]);return;}await route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="root"></div>'});});
 async function open(query,stored,pathname="/portal/patient"){
  await context.clearCookies({name:"synq_lang"});
  await page.goto("https://fixture.invalid"+pathname+query);
  await page.evaluate(value=>{localStorage.clear();if(value)localStorage.setItem("synq_lang",value);},stored);
  await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 }
 for(const [query,stored,expected] of [["","fr","fr"],["?lang=en","fr","en"],["?lang=fr","en","fr"],["",null,"en"],["?lang=fr&lang=en","en","en"]]){
 await open(query,stored);await page.evaluate(()=>window.mount());await page.waitForFunction(expected=>document.querySelector("main")?.lang===expected,expected);
 assert.equal(await page.getByRole("heading",{name:expected==="fr"?"Connexion requise":"Sign in required",exact:true}).count(),1);assert.equal(await page.locator('a[href="/portal?lang='+expected+'"]').count(),1);assertions++;
 await page.evaluate(()=>window.lang("fr"));await page.waitForFunction(lang=>document.querySelector("main")?.lang===lang,query==="?lang=en"?"en":"fr");assertions++;
 }
 await open("","fr","/portal/patient/patient-message-composer");await page.evaluate(()=>window.mount(false,"S06"));await page.locator('a[href="/portal/patient/patient-message-composer?lang=en"]').waitFor();assertions++;
 await open("","fr","/portal/patient/patient-message-composer");await page.evaluate(()=>window.mount(true,"S06"));await page.locator("textarea").fill("SYNTHETIC UNSAVED DRAFT");await page.evaluate(()=>window.lang("en"));await page.locator("dialog[open] form").getByRole("button",{name:"Save",exact:true}).waitFor();assert.equal(await page.locator("textarea").inputValue(),"SYNTHETIC UNSAVED DRAFT");assert.equal(new URL(page.url()).pathname,"/portal/patient/patient-message-composer");assert.equal(new URL(page.url()).searchParams.has("screen"),false);assertions++;
 await page.locator('header[data-module="M18"] select').selectOption("fr");await page.locator("dialog[open] form").getByRole("button",{name:"Enregistrer",exact:true}).waitFor();assert.equal(new URL(page.url()).searchParams.get("lang"),"fr");assert.equal(await page.locator("main[lang]").first().getAttribute("lang"),"fr");assert.equal(await page.locator("textarea").inputValue(),"SYNTHETIC UNSAVED DRAFT");assertions++;
 await open("","fr");await page.evaluate(()=>window.mount(false,"S01",true));await page.waitForFunction(()=>document.querySelector('[data-real-screen-id="M03-S04"]')?.lang==="fr");assert.equal(await page.getByRole("region",{name:"Chronologie du dossier",exact:true}).count(),1);assertions++;
 await page.evaluate(()=>window.lang("en"));await page.getByRole("region",{name:"Case timeline",exact:true}).waitFor();assert.equal(await page.locator('[data-real-screen-id="M03-S04"]').getAttribute("lang"),"en");assertions++;
 const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
 for(const language of ["fr","en"]){
  await page.goto("https://fixture.invalid/login?lang="+language);
  await page.addScriptTag({content:bundle});
  await page.evaluate(lang=>window.mountLogin(lang,true),language);
  await page.waitForFunction(lang=>document.documentElement.lang===lang&&localStorage.getItem("synq_lang")===lang,language);
  await page.goto("https://fixture.invalid/workforce/triage/triage-reassessment");
  await page.addScriptTag({content:bundle});
  await page.evaluate(()=>window.mount(false,"S01",true));
  await page.waitForFunction(lang=>document.querySelector('[data-real-screen-id="M03-S04"]')?.lang===lang,language);
  assertions++;
 }
 await context.clearCookies({name:"synq_lang"});
 await page.goto("https://fixture.invalid/login?workspace=operations&error=signin");
 await page.evaluate(()=>localStorage.setItem("synq_lang","fr"));
 await page.addScriptTag({content:bundle});
 await Promise.all([
  page.waitForURL(url=>url.pathname==="/login"&&url.searchParams.get("lang")==="fr"),
  page.evaluate(()=>window.mountLogin("en",false))
 ]);
 const returned=new URL(page.url());
 assert.equal(returned.searchParams.get("workspace"),"operations");
 assert.equal(returned.searchParams.get("error"),"signin");
 assertions++;
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"actual_React_portal_triage_and_login_language_navigation",assertions,clinicalCommands:0,livePatientIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
