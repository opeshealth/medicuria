/**
 * The preferences page shows the same on the server and in the browser when their time zones differ, so it does not jump or fail.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-gs06-hydration-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const originalTimezone=process.env.TZ;let browser,assertions=0;
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),client=path.join(temporary,"client.tsx"),server=path.join(temporary,"server.tsx"),component=path.join(root,"apps/web/app/workforce/clinical/StaffPreferences.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(){return "export default {};";};');await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=props=>React.createElement("a",props);`);
 await writeFile(server,`import React from "react";import {renderToString} from "react-dom/server";import Preferences from ${JSON.stringify(component)};export const html=renderToString(<React.StrictMode><Preferences/></React.StrictMode>);`);
 await writeFile(client,`import React from "react";import {hydrateRoot} from "react-dom/client";import Preferences from ${JSON.stringify(component)};window.__hydrationErrors=[];hydrateRoot(document.getElementById("root"),<React.StrictMode><Preferences/></React.StrictMode>,{onRecoverableError:error=>window.__hydrationErrors.push(error.message)});`);
 const config=(entry,filename,target)=>({mode:"development",target,entry,output:{path:temporary,filename,...(target==="node"?{library:{type:"commonjs2"}}:{})},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}});
 await new Promise((resolve,reject)=>webpack([config(server,"server.cjs","node"),config(client,"client.js","web")],(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 process.env.TZ="UTC";const {html}=require(path.join(temporary,"server.cjs"));assert.match(html,/Time display preview<\/span><p>—<\/p>/);assertions++;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 for(const testCase of [{zone:"UTC",lang:"en",format:"24h"},{zone:"Africa/Douala",lang:"fr",format:"12h"},{zone:"America/New_York",lang:"en",format:"24h"},{zone:"Africa/Douala",lang:"fr",storedLanguage:"en",shellLanguage:"fr",format:"24h"},{zone:"Africa/Douala",lang:"en",format:"24h",blocked:true}]){
  const context=await browser.newContext({timezoneId:testCase.zone}),page=await context.newPage(),errors=[];page.on("pageerror",error=>errors.push(error.message));page.on("console",message=>{if(message.type()==="error")errors.push(message.text());});
  await page.route("https://fixture.invalid/**",route=>route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body><script>window.process={env:{}}</script><div id="root">${html}</div></body></html>`}));
  await page.addInitScript(({testCase})=>{
   if(testCase.blocked){
    for(const method of ["getItem","setItem"])Object.defineProperty(Storage.prototype,method,{configurable:true,value(){throw new DOMException("Synthetic storage denial","SecurityError");}});
   }else{
    localStorage.setItem("medicuria.ui.preferences.v1",JSON.stringify({language:testCase.storedLanguage??testCase.lang,timeFormat:testCase.format,density:"compact",contrast:"high",motion:"reduced"}));
    if(testCase.shellLanguage)localStorage.setItem("synq_lang",testCase.shellLanguage);
   }
  },{testCase});
  await page.goto("https://fixture.invalid/");assert.equal(await page.locator(".syn-settings-note > p").first().textContent(),"—");await page.addScriptTag({content:await readFile(path.join(temporary,"client.js"),"utf8")});await page.locator('.syn-settings-status').waitFor({state:"attached"});
  const expected=await page.evaluate(({lang,format})=>new Date("2026-11-05T14:15:00.000Z").toLocaleTimeString(lang==="fr"?"fr-CM":"en-CM",{hour:"2-digit",minute:"2-digit",hour12:format==="12h"}),testCase);
  assert.equal(await page.locator(".syn-settings-note > p").first().textContent(),expected);assert.equal(await page.locator("section.syn-settings").getAttribute("lang"),testCase.lang);assert.deepEqual(await page.evaluate(()=>window.__hydrationErrors),[]);assert.deepEqual(errors,[]);assertions++;
  if(testCase.blocked){await page.getByRole("button",{name:"Save preferences",exact:true}).click();await page.getByText("This browser did not keep the preferences. They apply until you close the page.",{exact:true}).waitFor();assertions++;}
  else {const save=testCase.lang==="fr"?"Enregistrer les préférences":"Save preferences";await page.getByRole("button",{name:save,exact:true}).click();const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem("medicuria.ui.preferences.v1")));assert.equal(stored.language,testCase.lang);assert.equal(stored.timeFormat,testCase.format);assert.equal(stored.density,"compact");assert.equal(stored.contrast,"high");assert.equal(stored.motion,"reduced");assertions++;}
  if(testCase.shellLanguage){
   await page.getByRole("option",{name:"24 heures"}).count().then(count=>assert.equal(count,1));
   await page.evaluate(()=>{
    localStorage.setItem("synq_lang","en");
    document.documentElement.lang="en";
    window.dispatchEvent(new CustomEvent("synq-lang-change",{detail:"en"}));
   });
   await page.getByRole("heading",{name:"Personal settings and accessibility"}).waitFor();
   await page.getByLabel("Language",{exact:true}).selectOption("fr");
   await page.getByRole("button",{name:"Enregistrer les préférences"}).click();
   assert.equal(await page.evaluate(()=>localStorage.getItem("synq_lang")),"fr");
   assert.equal(await page.locator("html").getAttribute("lang"),"fr");assertions++;
  }
  await context.close();
 }
 console.log(JSON.stringify({scope:"actual_React_SSR_UTC_and_StrictMode_Chrome_hydration",assertions,timezones:["UTC","Africa/Douala","America/New_York"],storageBlockedCase:true,liveHospitalIntegration:false}));
}finally{if(originalTimezone===undefined)delete process.env.TZ;else process.env.TZ=originalTimezone;await browser?.close();await rm(temporary,{recursive:true,force:true});}
