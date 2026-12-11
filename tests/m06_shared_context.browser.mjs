import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m06-context-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",EA="33333333-3333-4333-8333-333333333333",EB="44444444-4444-4444-8444-444444444444",O="55555555-5555-4555-8555-555555555555";
let browser,assertions=0,deny=0,listHold=null,postHold=null;const commands=[],errors=[];let revision=1,summaryHold=null,summaryMismatch=false,lineageMismatch=false;const reads=[];
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(){return "export default {};";};');await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=props=>React.createElement("a",props);`);
 await writeFile(entry,`import React,{useEffect,useState} from "react";import {createRoot} from "react-dom/client";import Capture from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationCapture.tsx"))};import Workspace from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationWorkspace.tsx"))};import {PolicyReview} from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationGovernance.tsx"))};import {setShellLang,useShellLangSync} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/lang-sync.ts"))};import {handoffToObservationCapture} from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/observation-handoff.ts"))};function Fixture(){const [screen,setScreen]=useState("none");window.__screen=setScreen;window.__seed=handoffToObservationCapture;const [shellLanguage,setShellLanguage]=useState("en");useShellLangSync(setShellLanguage);useEffect(()=>{document.documentElement.lang=shellLanguage;},[shellLanguage]);window.__language=setShellLang;return <div data-fixture-shell-language={shellLanguage}>{screen==="capture"?<Capture key={screen}/>:screen==="verify"?<React.Fragment key={screen}><Workspace screenId="M06-S03"/><PolicyReview/></React.Fragment>:screen==="correct"?<Workspace key={screen} screenId="M06-S05"/>:<p>Fixture</p>}</div>;}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});const context=await browser.newContext(),page=await context.newPage();await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-a",url:"https://fixture.invalid",secure:true}]);page.on("pageerror",e=>errors.push(e.message));
 const reply=(route,status,data)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(data)});
 await page.route("https://fixture.invalid/**",async route=>{
 const req=route.request(),url=new URL(req.url());if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'});return;}
 if(url.pathname==="/api/registry/proxy/page"){await reply(route,200,{items:[A,B].map(patientId=>({patientId,identityStatus:"VERIFIED"}))});return;}
 if(url.pathname.startsWith("/api/registry/proxy/read/")){await reply(route,200,{legalName:"SYNTHETIC",dateOfBirth:null});return;}
 if(url.pathname.includes("encounter-worklist-patient/")){const id=url.pathname.split("/").pop();await reply(route,200,{items:[{patientId:id,encounterId:id===A?EA:EB,stage:"ACTIVE",revision:1}]});return;}
 reads.push(url.pathname);if(deny){await reply(route,deny,{error:"synthetic_denied"});return;}
 const parts=url.pathname.split("/"),patientId=parts[4],encounterId=parts[5];
 if(url.pathname.endsWith("/summary")){if(summaryHold)await summaryHold.promise;await reply(route,200,{resource:"summary",facilityId:O,patientId:summaryMismatch?B:patientId,encounterId,data:{encounterId,revision,stage:"ACTIVE"}});return;}
 if(req.method()==="POST"){commands.push({path:url.pathname,body:req.postDataJSON()});if(postHold)await postHold.promise;revision++;await reply(route,200,{revision});return;}
 if(url.pathname.includes("/lineage")){await reply(route,200,{resource:"lineage",facilityId:O,patientId:lineageMismatch?B:patientId,encounterId,data:{lineage:[{id:O,code:"SYNTHETIC",value:"OLD PRIVATE VALUE",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING",replaces:null}]}});return;}
 if(url.pathname.endsWith("/observations")){const hold=listHold;if(hold)await hold.promise;await reply(route,200,{patientId,encounterId,data:{observations:[{id:O,code:"SYNTHETIC",value:"OLD PRIVATE VALUE",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING"}]}});return;}
 await reply(route,404,{error:"fixture_missing"});
 });
 await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 let discard=false;page.on("dialog",dialog=>discard?dialog.accept():dialog.dismiss());
 const ready=()=>page.locator('[data-m06-lifecycle-status="ready"]').waitFor();
 const select=async(patient,encounter)=>{await page.locator(`#lr-patient option[value="${patient}"]`).waitFor({state:"attached"});await page.locator("#lr-patient").selectOption(patient);await page.locator(`#lr-encounter option[value="${encounter}"]`).waitFor({state:"attached"});await page.locator("#lr-encounter").selectOption(encounter);await ready();};
 // Match the complete canonical S03 composition: reader + verification + independent policy review.
 // Locale-only cases issue no clinical commands and preserve the selected context and focused control.
 const localeMatches=async expected=>{
  await page.waitForFunction(language=>document.documentElement.lang===language&&document.querySelector("[data-fixture-shell-language]")?.getAttribute("data-fixture-shell-language")===language&&[...document.querySelectorAll("main[lang],section.syn-m06[lang]")].every(pane=>pane.lang===language),expected,{timeout:5000});
  assert.equal(await page.evaluate(()=>localStorage.getItem("synq_lang")),expected);
 };
 const localeClick=async(button,language)=>{
  await button.click();await localeMatches(language);
  assert.equal(await page.locator('.syn-long-language').getAttribute('aria-label'),language==="fr"?"Langue":"Language");
  assert.equal(await button.evaluate(element=>element===document.activeElement),true);
  assert.equal(await page.locator("#lr-patient").inputValue(),A);
  assert.equal(await page.locator("#lr-encounter").inputValue(),EA);
 };
 const languageCommandCount=commands.length;
 for(const screen of ["verify","correct"]){
  await page.evaluate(()=>{window.__language("fr");window.__screen("none");});await page.getByText("Fixture",{exact:true}).waitFor();
  await page.evaluate(screen=>window.__screen(screen),screen);await localeMatches("fr");
  if(screen==="verify")assert.equal(await page.locator("section.syn-m06").count(),2);
  assertions++;
  await select(A,EA);
  const reader=page.locator(".syn-long-language");
  await localeClick(reader.getByRole("button",{name:"EN",exact:true}),"en");assertions++;
  const actionPane=page.locator(screen==="verify"?'section[aria-labelledby="m06-v-h"]':'section[aria-labelledby="m06-c-h"]');
  await localeClick(actionPane.locator("header button"),"fr");assertions++;
  await localeClick(reader.getByRole("button",{name:"EN",exact:true}),"en");
  if(screen==="verify"){
   const policy=page.locator('section[aria-labelledby="m06-p-h"] header button');
   await localeClick(policy,"fr");await localeClick(policy,"en");assertions++;
  }
  await localeClick(reader.getByRole("button",{name:"FR",exact:true}),"fr");assertions++;
 }
 assert.equal(commands.length,languageCommandCount);assertions++;
 await page.evaluate(()=>{window.__language("en");window.__screen("none");});await page.getByText("Fixture",{exact:true}).waitFor();
 // The memory-only handoff survives StrictMode replay, seeds identifiers only, and causes a matched summary read.
 await page.evaluate(({A,EA})=>{window.__seed({patient:A,encounter:EA});window.__screen("capture");},{A,EA});
 await page.locator('[data-clinical-status="ready"]').waitFor();assert.equal(await page.locator("#obs-patient").inputValue(),A);assert.equal(await page.locator("#obs-encounter").inputValue(),EA);assert.equal(await page.getByLabel("Observation code",{exact:true}).inputValue(),"");assert.equal(await page.getByLabel("Value",{exact:true}).inputValue(),"");assert.equal(commands.length,0);assertions++;
 await page.getByLabel("Observation code",{exact:true}).fill("SYNTHETIC UNSAVED");await page.getByRole("link",{name:"Back to your workspace",exact:true}).click();assert.equal(new URL(page.url()).pathname,"/");assert.equal(await page.getByLabel("Observation code",{exact:true}).inputValue(),"SYNTHETIC UNSAVED");assertions++;
 deny=401;await page.getByRole("button",{name:"Load encounter",exact:true}).click();await page.locator('[data-clinical-status="login"]').waitFor();assert.equal(await page.locator("#obs-patient").inputValue(),"");deny=0;await page.evaluate(()=>window.__screen("none"));await page.getByText("Fixture",{exact:true}).waitFor();await page.evaluate(()=>window.__screen("capture"));await page.locator("#obs-patient").waitFor();assert.equal(await page.locator("#obs-patient").inputValue(),"");assertions++;
 // Cookie continuity changes during the destination read scrub the consumed hint even if the server permits the record.
 await page.evaluate(()=>window.__screen("none"));await page.getByText("Fixture",{exact:true}).waitFor();summaryHold=defer();await page.evaluate(({A,EA})=>{window.__seed({patient:A,encounter:EA});window.__screen("capture");},{A,EA});await page.locator('[data-clinical-status="loading"]').waitFor();await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-b",url:"https://fixture.invalid",secure:true}]);summaryHold.resolve();summaryHold=null;await page.locator('[data-clinical-status="login"]').waitFor();assert.equal(await page.locator("#obs-patient").inputValue(),"");assertions++;
 await page.evaluate(()=>window.__screen("verify"));await select(A,EA);assert.equal(await page.locator("#obsl-patient").count(),0);assert.equal(await page.locator("#lr-patient").count(),1);assert.ok(reads.some(p=>p===`/api/clinical/longitudinal/${A}/${EA}/summary`));assertions++;
 await page.getByLabel("Observation ID",{exact:true}).fill(O);await page.getByRole("button",{name:"Inspect observation",exact:true}).click();await page.getByText("OLD PRIVATE VALUE",{exact:true}).waitFor();await page.getByLabel("Reason (required to reject or request a recheck)",{exact:true}).fill("SYNTHETIC DRAFT");await page.locator("#lr-patient").selectOption(B);assert.equal(await page.locator("#lr-patient").inputValue(),A);assert.equal(await page.getByLabel("Reason (required to reject or request a recheck)",{exact:true}).inputValue(),"SYNTHETIC DRAFT");await page.getByRole("link",{name:"Back to your workspace",exact:true}).click();assert.equal(new URL(page.url()).pathname,"/");assert.equal(await page.getByLabel("Reason (required to reject or request a recheck)",{exact:true}).inputValue(),"SYNTHETIC DRAFT");assertions++;
 discard=true;await page.locator("#lr-patient").selectOption(B);assert.equal(await page.getByText("OLD PRIVATE VALUE",{exact:true}).count(),0);assert.equal(await page.getByLabel("Observation ID",{exact:true}).count(),0);await page.locator(`#lr-encounter option[value="${EB}"]`).waitFor({state:"attached"});await page.locator("#lr-encounter").selectOption(EB);await ready();assert.equal(await page.getByLabel("Observation ID",{exact:true}).inputValue(),"");assert.equal(await page.getByLabel("Reason (required to reject or request a recheck)",{exact:true}).inputValue(),"");assertions++;
 await page.getByLabel("Observation ID",{exact:true}).fill(O);postHold=defer();await page.getByRole("button",{name:"Verify observation",exact:true}).click();await page.locator('[data-m06-lifecycle-status="saving"]').waitFor();assert.equal(await page.locator("#lr-patient").isDisabled(),true);assert.equal(await page.locator("#lr-encounter").isDisabled(),true);await page.getByRole("link",{name:"Back to your workspace",exact:true}).click();assert.equal(new URL(page.url()).pathname,"/");postHold.resolve();postHold=null;await page.locator('[data-m06-lifecycle-status="done"]').waitFor();assert.equal(commands.length,1);assert.ok(commands[0].path.includes(`/${B}/${EB}/`));assertions++;
 // The upper read independently checks the selected patient and encounter.
 await page.getByLabel("Clinical note or observation",{exact:true}).fill(O);await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await page.locator('[data-clinical-status="ready"]').waitFor();assert.ok(reads.some(p=>p===`/api/clinical/longitudinal/${B}/${EB}/observations/${O}/lineage`));assertions++;
 deny=403;await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#lr-patient")?.value==="");assert.equal(await page.getByLabel("Observation ID",{exact:true}).count(),0);assert.equal(await page.getByText("OLD PRIVATE VALUE",{exact:true}).count(),0);deny=0;assertions++;
 await page.evaluate(()=>window.__screen("correct"));await select(A,EA);await page.getByLabel("Original observation ID",{exact:true}).fill(O);await page.getByRole("button",{name:"Inspect observation",exact:true}).click();await page.getByLabel("Corrected value",{exact:true}).fill("SYNTHETIC UNSAVED");discard=false;await page.locator("#lr-patient").selectOption(B);assert.equal(await page.locator("#lr-patient").inputValue(),A);assert.equal(await page.getByLabel("Corrected value",{exact:true}).inputValue(),"SYNTHETIC UNSAVED");discard=true;await page.getByRole("button",{name:"Clear patient context",exact:true}).click();assert.equal(await page.locator("#lr-patient").inputValue(),"");assert.equal(await page.getByLabel("Corrected value",{exact:true}).count(),0);assertions++;
 lineageMismatch=true;await select(A,EA);await page.getByLabel("Original observation ID",{exact:true}).fill(O);await page.getByRole("button",{name:"Inspect observation",exact:true}).click();await page.locator('[data-m06-lifecycle-status="unavailable"]').waitFor();assert.equal(await page.getByLabel("Original observation ID",{exact:true}).count(),0);assertions++;lineageMismatch=false;await page.getByRole("button",{name:"Clear patient context",exact:true}).click();
 summaryMismatch=true;await page.locator(`#lr-patient option[value="${A}"]`).waitFor({state:"attached"});await page.locator("#lr-patient").selectOption(A);await page.locator(`#lr-encounter option[value="${EA}"]`).waitFor({state:"attached"});await page.locator("#lr-encounter").selectOption(EA);await page.locator('[data-m06-lifecycle-status="unavailable"]').waitFor();assert.equal(await page.getByLabel("Original observation ID",{exact:true}).count(),0);assert.equal(commands.length,1);assertions++;
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"synthetic_API_real_React_StrictMode_Chrome_M06_shared_context_and_M05_receiver",assertions,syntheticCommands:commands.length,liveClinicalIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
