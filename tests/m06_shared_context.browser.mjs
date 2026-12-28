/**
 * The vital-signs pages share one patient and one signed-in person, in a real browser with invented answers: an answer for another
 * patient or person is refused.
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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m06-context-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",EA="33333333-3333-4333-8333-333333333333",EB="44444444-4444-4444-8444-444444444444",O="55555555-5555-4555-8555-555555555555";
/** The hospital patient numbers the registry gives with a patient; the pages show these, never a piece of the internal reference. */
const NUMBERS={[A]:"SPH-0000001",[B]:"SPH-0000002"};
let browser,assertions=0,deny=0,listHold=null,postHold=null;const commands=[],errors=[];let revision=1,summaryHold=null,summaryMismatch=false,lineageMismatch=false;const reads=[];
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(){return "export default {};";};');await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=props=>React.createElement("a",props);`);
 await writeFile(entry,`import React,{useEffect,useState} from "react";import {createRoot} from "react-dom/client";import {CurrentStaff} from ${JSON.stringify(path.join(root,"apps/web/components/app-shell/CurrentStaff.tsx"))};import Capture from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationCapture.tsx"))};import Workspace from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationWorkspace.tsx"))};import {PolicyReview} from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationGovernance.tsx"))};import {setShellLang,useShellLangSync} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/lang-sync.ts"))};import {handoffToObservationCapture} from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/observation-handoff.ts"))};function Fixture(){const [screen,setScreen]=useState("none");window.__screen=setScreen;window.__seed=handoffToObservationCapture;const [shellLanguage,setShellLanguage]=useState("en");useShellLangSync(setShellLanguage);useEffect(()=>{document.documentElement.lang=shellLanguage;},[shellLanguage]);window.__language=setShellLang;return <div data-fixture-shell-language={shellLanguage}>{screen==="capture"?<Capture key={screen}/>:screen==="verify"?<React.Fragment key={screen}><Workspace screenId="M06-S03"/><PolicyReview/></React.Fragment>:screen==="correct"?<Workspace key={screen} screenId="M06-S05"/>:<p>Fixture</p>}</div>;}createRoot(document.getElementById("root")).render(<React.StrictMode><CurrentStaff.Provider value="staff-a"><Fixture/></CurrentStaff.Provider></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});const context=await browser.newContext(),page=await context.newPage();await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-a",url:"https://fixture.invalid",secure:true}]);page.on("pageerror",e=>errors.push(e.message));
 const reply=(route,status,data)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(data)});
 await page.route("https://fixture.invalid/**",async route=>{
 const req=route.request(),url=new URL(req.url());if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'});return;}
 if(url.pathname==="/api/operations/auth/screen-lock"){await reply(route,200,{state:"active",person:req.headers()["x-synq-ops-csrf"]==="synthetic-session-b"?"staff-b":"staff-a",tag:"t",expiresIn:900});return;}
 if(url.pathname==="/api/registry/proxy/page"){await reply(route,200,{items:[A,B].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:"VERIFIED"}))});return;}
 if(url.pathname.startsWith("/api/registry/proxy/read/")){const patientId=url.pathname.split("/").pop();await reply(route,200,{patientId,patientNumber:NUMBERS[patientId],legalName:"SYNTHETIC",dateOfBirth:null});return;}
 if(url.pathname.includes("encounter-worklist-patient/")){const id=url.pathname.split("/").pop();await reply(route,200,{items:[{patientId:id,encounterId:id===A?EA:EB,stage:"ACTIVE",revision:1}]});return;}
 reads.push(url.pathname);if(deny){await reply(route,deny,{error:"synthetic_denied"});return;}
 const parts=url.pathname.split("/"),patientId=parts[4],encounterId=parts[5];
 if(url.pathname.endsWith("/summary")){if(summaryHold)await summaryHold.promise;await reply(route,200,{resource:"summary",facilityId:O,patientId:summaryMismatch?B:patientId,encounterId,data:{encounterId,revision,stage:"ACTIVE"}});return;}
 if(req.method()==="POST"){commands.push({path:url.pathname,body:req.postDataJSON()});if(postHold)await postHold.promise;revision++;await reply(route,200,{revision});return;}
 if(url.pathname.includes("/lineage")){await reply(route,200,{resource:"lineage",facilityId:O,patientId:lineageMismatch?B:patientId,encounterId,data:{lineage:[{id:O,code:"SYNTHETIC",value:"OLD PRIVATE VALUE",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING",replaces:null}]}});return;}
 if(url.pathname.endsWith("/observations")){const hold=listHold;if(hold)await hold.promise;await reply(route,200,{resource:"observations",facilityId:O,patientId,encounterId,data:{observations:[{id:O,code:"SYNTHETIC",value:"OLD PRIVATE VALUE",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING"}]}});return;}
 await reply(route,404,{error:"fixture_missing"});
 });
 page.setDefaultTimeout(8000); await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 const nativeDialogs=[];page.on("dialog",dialog=>{nativeDialogs.push(dialog.message());return dialog.accept();});
 const button=name=>page.getByRole("button",{name,exact:true}),field=name=>page.getByLabel(new RegExp("^"+name.replace(/[\\()]/g,"\\$&")+"( \\*.*)?$"));
 const reader=page.locator("section.syn-long"),pane=page.locator("section.syn-m06").first(),paneMeasure=pane.locator("label select").filter({has:page.locator('option[value="HEART_RATE"]')}).first(),banner=prefix=>page.locator(`[data-patient-context="${prefix}"]`);
 const ready=()=>page.locator('[data-m06-lifecycle-status="ready"]').waitFor({state:"attached"});
 const shows=async(prefix,patient,encounter)=>{await banner(prefix).getByText(NUMBERS[patient]).first().waitFor();const words=(await banner(prefix).innerText()).toLowerCase();return words.includes(encounter.slice(0,8));};
 // One visit per patient: the page takes it by itself, so choosing the patient is enough.
 const pickPatient=async patient=>{await page.locator(`#lr-patient option[value="${patient}"]`).waitFor({state:"attached"});await page.locator("#lr-patient").selectOption(patient);};
 const select=async(patient,encounter)=>{await pickPatient(patient);await ready();assert.equal(await shows("lr",patient,encounter),true);};
 /** Answers the page's own question about typed text: true discards it, false stays. */
 const answer=async discard=>{const asked=page.locator("dialog[open]");await asked.waitFor();assert.match(await asked.innerText(),/Discard unsaved changes\?/);await asked.locator("button")[discard?"last":"first"]().click();await page.waitForFunction(()=>!document.querySelector("dialog[open]"));};
 const confirm=async()=>{const asked=page.locator("dialog[open]");await asked.waitFor();await asked.getByRole("button",{name:"Confirm",exact:true}).click();};
 const chooseValue=async()=>{await paneMeasure.selectOption("HEART_RATE");await pane.getByRole("button",{name:"Choose",exact:true}).first().click();};
 const inspectValue=async()=>{await chooseValue();await pane.getByText("History of this value",{exact:true}).waitFor();await ready();};
 const closed=async()=>{await page.evaluate(()=>window.__screen("none"));await page.getByText("Fixture",{exact:true}).waitFor();};
 // Match the complete canonical S03 composition: reader + verification + independent policy review.
 // Locale-only cases issue no clinical commands and preserve the selected context and focused control.
 const localeMatches=async expected=>{
  await page.waitForFunction(language=>document.documentElement.lang===language&&document.querySelector("[data-fixture-shell-language]")?.getAttribute("data-fixture-shell-language")===language&&[...document.querySelectorAll("section.syn-long[lang],section.syn-m06[lang]")].every(pane=>pane.lang===language),expected,{timeout:5000});
  assert.equal(await page.evaluate(()=>localStorage.getItem("synq_lang")),expected);
 };
 const localeClick=async(control,language)=>{
  await control.click();await localeMatches(language);
  assert.equal(await reader.getByRole("button",{name:language==="fr"?"Changer de patient":"Change patient",exact:true}).count(),1);
  assert.equal(await control.evaluate(element=>element===document.activeElement),true);
  assert.equal(await shows("lr",A,EA),true);
 };
 const languageCommandCount=commands.length;
 for(const screen of ["verify","correct"]){
  await page.evaluate(()=>window.__language("fr"));await closed();
  await page.evaluate(screen=>window.__screen(screen),screen);await localeMatches("fr");
  if(screen==="verify")assert.equal(await page.locator("section.syn-m06").count(),2);
  assertions++;
  await select(A,EA);
  // The shell's language reaches the reader and every pane.
  await page.evaluate(()=>window.__language("en"));await localeMatches("en");assert.equal(await shows("lr",A,EA),true);assertions++;
  const actionPane=page.locator(screen==="verify"?'section[aria-labelledby="m06-v-h"]':'section[aria-labelledby="m06-c-h"]');
  await localeClick(actionPane.locator(":scope > header button"),"fr");assertions++;
  await localeClick(actionPane.locator(":scope > header button"),"en");
  if(screen==="verify"){
   const policy=page.locator('section[aria-labelledby="m06-p-h"] > header button');
   await localeClick(policy,"fr");await localeClick(policy,"en");assertions++;
  }
  await page.evaluate(()=>window.__language("fr"));await localeMatches("fr");assert.equal(await shows("lr",A,EA),true);assertions++;
 }
 assert.equal(commands.length,languageCommandCount);assertions++;
 await page.evaluate(()=>window.__language("en"));await closed();
 // The memory-only handoff survives StrictMode replay, seeds identifiers only, and causes a matched summary read.
 const captureReady=()=>page.locator('[data-clinical-status="ready"]').waitFor({state:"attached"}),single=()=>page.getByRole("tab",{name:"One observation",exact:true}).click();
 const code=field("Measurement code"),value=field("Value");
 await page.evaluate(({A,EA})=>{window.__seed({patient:A,encounter:EA});window.__screen("capture");},{A,EA});
 await captureReady();assert.equal(await shows("obs",A,EA),true);await single();assert.equal(await code.inputValue(),"");assert.equal(await value.inputValue(),"");assert.equal(commands.length,0);assertions++;
 // Typed text: a link away asks first, and staying keeps the page and the text.
 await code.fill("SYNTHETIC UNSAVED");await page.getByRole("link",{name:"Patient chart",exact:true}).click();await answer(false);assert.equal(new URL(page.url()).pathname,"/");assert.equal(await code.inputValue(),"SYNTHETIC UNSAVED");assertions++;
 // The session ends: the typed text stays for the same person, and a new opening does not bring the text back.
 deny=401;await page.locator("#ob-list-code").selectOption("HEART_RATE");await page.locator('[data-clinical-status="login"]').waitFor({state:"attached"});assert.equal(await code.inputValue(),"SYNTHETIC UNSAVED");deny=0;await closed();await page.evaluate(()=>window.__screen("capture"));await page.locator("#obs-patient").waitFor();assert.equal(await page.locator("#obs-patient").inputValue(),"");assertions++;
 // Another person signing in during the destination read scrubs the consumed hint even if the server permits the record.
 await closed();summaryHold=defer();await page.evaluate(({A,EA})=>{window.__seed({patient:A,encounter:EA});window.__screen("capture");},{A,EA});await page.locator('[data-clinical-status="loading"]').waitFor({state:"attached"});await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-b",url:"https://fixture.invalid",secure:true}]);summaryHold.resolve();summaryHold=null;await page.locator('[data-clinical-status="denied"]').waitFor({state:"attached"});assert.equal(await page.locator("#obs-patient").inputValue(),"");assertions++;
 // Verification: one patient choice for the reader and the pane; the pane reads the summary for itself.
 const reason=field("Reason (required to reject or request a recheck)"),old=pane.getByText("OLD PRIVATE VALUE",{exact:true}),readsBefore=reads.length;
 await closed();await page.evaluate(()=>window.__screen("verify"));await select(A,EA);assert.equal(await page.locator("#obsl-patient").count(),0);assert.equal(await banner("lr").count(),1);assert.ok(reads.slice(readsBefore).includes(`/api/clinical/longitudinal/${A}/${EA}/summary`));assertions++;
 await inspectValue();await old.first().waitFor();await reason.fill("SYNTHETIC DRAFT");
 // "Change patient" with typed text asks, and staying keeps everything.
 await button("Change patient").click();await answer(false);assert.equal(await shows("lr",A,EA),true);assert.equal(await reason.inputValue(),"SYNTHETIC DRAFT");assertions++;
 await button("Change patient").click();await answer(true);await page.locator("#lr-patient").waitFor();assert.equal(await old.count(),0);assert.equal(await reason.count(),0);
 await select(B,EB);assert.equal(await paneMeasure.inputValue(),"");assert.equal(await old.count(),0);assert.equal(await reason.count(),0);await inspectValue();assert.equal(await reason.inputValue(),"");assertions++;
 // A command on its way locks the patient; it goes to the patient and visit on screen.
 postHold=defer();await button("Verify observation").click();await confirm();await page.locator('[data-m06-lifecycle-status="saving"]').waitFor({state:"attached"});assert.equal(await button("Change patient").isDisabled(),true);assert.equal(await button("Clear selection").isDisabled(),true);
 postHold.resolve();postHold=null;await page.locator('[data-m06-lifecycle-status="done"]').waitFor({state:"attached"});assert.equal(commands.length,1);assert.ok(commands[0].path.includes(`/${B}/${EB}/`));assert.equal(commands[0].body.operation,"observation.verify");assert.equal(commands[0].body.inputs.observationId,O);assertions++;
 // The upper read independently checks the selected patient and encounter.
 const lineage=`/api/clinical/longitudinal/${B}/${EB}/observations/${O}/lineage`,lineageReads=()=>reads.filter(p=>p===lineage).length,seenLineage=lineageReads();
 await reader.getByLabel(/^Measurement$/).selectOption("8867-4");await reader.getByRole("button",{name:"Show corrections",exact:true}).first().click();await reader.getByRole("heading",{name:"Correction history",exact:true}).waitFor();assert.equal(lineageReads(),seenLineage+1);assertions++;
 // Access is refused on the next read: patient, values and pane are emptied together.
 deny=403;await reader.getByLabel(/^Measurement$/).selectOption("8310-5");await page.waitForFunction(()=>document.querySelector("#lr-patient")?.value==="");assert.equal(await page.getByText(/OLD PRIVATE VALUE/).count(),0);assert.equal(await reason.count(),0);assert.equal(await paneMeasure.count(),0);deny=0;assertions++;
 // Correction: the same question for typed text, from the reader and from the pane.
 const corrected=field("Corrected value");
 await page.evaluate(()=>window.__screen("correct"));await select(A,EA);await inspectValue();await corrected.fill("SYNTHETIC UNSAVED");await button("Change patient").click();await answer(false);assert.equal(await shows("lr",A,EA),true);assert.equal(await corrected.inputValue(),"SYNTHETIC UNSAVED");await button("Clear selection").click();await answer(true);await page.locator("#lr-patient").waitFor();assert.equal(await page.locator("#lr-patient").inputValue(),"");assert.equal(await corrected.count(),0);assertions++;
 // A history or a summary that names another patient is refused.
 lineageMismatch=true;await select(A,EA);await chooseValue();await page.locator('[data-m06-lifecycle-status="unavailable"]').waitFor({state:"attached"});assert.equal(await corrected.count(),0);assert.equal(await pane.getByText("OLD PRIVATE VALUE",{exact:true}).count(),0);assertions++;lineageMismatch=false;await button("Clear selection").click();await page.locator("#lr-patient").waitFor();
 summaryMismatch=true;await pickPatient(A);await page.locator('[data-m06-lifecycle-status="unavailable"]').waitFor({state:"attached"});assert.equal(await paneMeasure.count(),0);assert.equal(commands.length,1);assertions++;
 assert.deepEqual(nativeDialogs,[],"the page asks in its own dialog");
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"synthetic_API_real_React_StrictMode_Chrome_M06_shared_context_and_M05_receiver",assertions,syntheticCommands:commands.length,liveClinicalIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
