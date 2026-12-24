/**
 * Vital signs when the user changes patient during a slow read or write, in a real browser with invented answers: nothing typed or shown
 * for one patient reaches another.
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
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",EA="33333333-3333-4333-8333-333333333333",EA2="66666666-6666-4666-8666-666666666666",EB="44444444-4444-4444-8444-444444444444",O="55555555-5555-4555-8555-555555555555";
/** The hospital patient numbers the registry gives with a patient; the pages show these, never a piece of the internal reference. */
const NUMBERS={[A]:"SPH-0000001",[B]:"SPH-0000002"};
let browser,assertions=0,deny=0,listHold=null,postHold=null;const commands=[],errors=[];let revision=1;
const receipts=new Map();let loseReceiptFor=null,declineOperation=null;
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(){return "export default {};";};');await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=props=>React.createElement("a",props);`);
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import Capture from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationCapture.tsx"))};import {ObservationVerification,ObservationCorrection} from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationLifecycle.tsx"))};function Fixture(){const [screen,setScreen]=useState("capture");window.__screen=setScreen;return screen==="capture"?<Capture key={screen}/>:screen==="verify"?<ObservationVerification key={screen}/>:<ObservationCorrection key={screen}/>;}createRoot(document.getElementById("root")).render(<Fixture/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});const context=await browser.newContext(),page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));const nativeDialogs=[];page.on("dialog",dialog=>{nativeDialogs.push(dialog.message());return dialog.accept();});
 const reply=(route,status,data)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(data)});
 await page.route("https://fixture.invalid/**",async route=>{
 const req=route.request(),url=new URL(req.url());if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'});return;}
 if(url.pathname==="/api/registry/proxy/page"){await reply(route,200,{items:[A,B].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:"VERIFIED"}))});return;}
 if(url.pathname.startsWith("/api/registry/proxy/read/")){const patientId=url.pathname.split("/").pop();await reply(route,200,{patientId,patientNumber:NUMBERS[patientId],legalName:"SYNTHETIC",dateOfBirth:null});return;}
 if(url.pathname.includes("encounter-worklist-patient/")){const id=url.pathname.split("/").pop();await reply(route,200,{items:(id===A?[EA,EA2]:[EB]).map(encounterId=>({patientId:id,encounterId,stage:"ACTIVE",revision:1}))});return;}
 if(deny){await reply(route,deny,{error:"synthetic_denied"});return;}
 const parts=url.pathname.split("/"),patientId=parts[4],encounterId=parts[5];
 if(url.pathname.endsWith("/summary")){await reply(route,200,{patientId,encounterId,data:{revision}});return;}
 if(req.method()==="POST"){
  const body=req.postDataJSON();
  commands.push({path:url.pathname,body});
  if(postHold)await postHold.promise;
  const previous=receipts.get(body.commandId);
  if(previous){
   assert.deepEqual(previous.request,{path:url.pathname,body},"a replay must be the identical scoped request");
   await reply(route,200,{revision:previous.revision,replay:true});return;
  }
  if(body.operation===declineOperation){await reply(route,422,{error:"fixture_declined"});return;}
  if(revision!==body.expectedRevision){await reply(route,409,{error:"fixture_revision_conflict"});return;}
  revision++;
  receipts.set(body.commandId,{request:{path:url.pathname,body},revision});
  if(body.operation===loseReceiptFor){loseReceiptFor=null;await route.abort("failed");return;}
  await reply(route,200,{revision,replay:false});return;
 }
 if(url.pathname.includes("/lineage")){await reply(route,200,{patientId,encounterId,data:{lineage:[{id:O,code:"SYNTHETIC",value:patientId===A?"OLD PRIVATE VALUE":"VALUE OF PATIENT B",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING",replaces:null}]}});return;}
 if(url.pathname.endsWith("/observations")){const hold=listHold;if(hold)await hold.promise;await reply(route,200,{patientId,encounterId,data:{observations:[{id:O,code:"SYNTHETIC",value:patientId===A?"OLD PRIVATE VALUE":"VALUE OF PATIENT B",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING"}]}});return;}
 await reply(route,404,{error:"fixture_missing"});
 });
 await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 // The page as staff use it: one patient at a time in the banner, "Change patient" to leave them, the visit loads by itself once chosen. Patient A has two
 // visits, so the visit is chosen from the list; patient B has one, which the page takes by itself.
 const button=name=>page.getByRole("button",{name,exact:true}),field=name=>page.getByLabel(new RegExp("^"+name.replace(/[()]/g,"\\$&")+"( \\*.*)?$"));
 const discard=async()=>{const asked=page.locator("dialog[open]");await asked.waitFor();assert.match(await asked.innerText(),/Discard unsaved changes\?/);await asked.locator("button").last().click();await asked.waitFor({state:"detached"}).catch(async()=>{assert.equal(await page.locator("dialog[open]").count(),0);});};
 const choosePatient=async(prefix,patient)=>{await page.locator(`#${prefix}-patient option[value="${patient}"]`).waitFor({state:"attached"});await page.locator(`#${prefix}-patient`).selectOption(patient);};
 const chooseVisit=async(prefix,encounter)=>{await page.locator(`#${prefix}-encounter option[value="${encounter}"]`).waitFor({state:"attached"});await page.locator(`#${prefix}-encounter`).selectOption(encounter);};
 const banner=page.locator('[data-patient-context="obs"]');
 const captureReady=()=>page.locator('[data-clinical-status="ready"]').waitFor({state:"attached"});
 const single=()=>page.getByRole("tab",{name:"One observation",exact:true}).click();
 const value=field("Value"),code=field("Measurement code"),listPick=page.locator("#ob-list-code"),old=page.getByText("OLD PRIVATE VALUE",{exact:true});

 // Typed text of patient A: leaving asks first, "stay" keeps it, leaving takes it off the screen, and patient B starts empty.
 await choosePatient("obs",A);await chooseVisit("obs",EA);await captureReady();await single();
 await value.fill("SYNTHETIC OLD INPUT");await code.fill("SYNTHETIC");
 await button("Change patient").click();await page.locator("dialog[open]").waitFor();await page.locator("dialog[open] button").first().click();
 assert.equal(await value.inputValue(),"SYNTHETIC OLD INPUT");await banner.getByText(NUMBERS[A]).first().waitFor();assertions++;
 await button("Change patient").click();await discard();await page.locator("#obs-patient").waitFor();
 assert.equal(await value.count(),0);assert.equal(await page.getByText(/SYNTHETIC OLD INPUT/).count(),0);assert.equal(commands.length,0);assertions++;
 await choosePatient("obs",B);await captureReady();await single();
 await banner.getByText(NUMBERS[B]).first().waitFor();assert.ok(!(await banner.innerText()).includes(NUMBERS[A]));
 assert.equal(await value.inputValue(),"");assert.equal(await code.inputValue(),"");assertions++;

 // Recorded readings of patient A are shown for A. A list asked for A that answers after the change to B is dropped, and B sees only B's own.
 await button("Change patient").click();await choosePatient("obs",A);await chooseVisit("obs",EA);await captureReady();
 await listPick.selectOption("HEART_RATE");await old.waitFor();
 listHold=defer();const heldA=page.waitForRequest(q=>q.url().includes(`/${A}/${EA}/observations?code=BODY_TEMPERATURE`));await listPick.selectOption("BODY_TEMPERATURE");await heldA;
 await button("Change patient").click();await choosePatient("obs",B);await captureReady();const held=listHold;listHold=null;held.resolve();await page.waitForTimeout(200);
 assert.equal(await old.count(),0);assert.equal(await listPick.inputValue(),"");assertions++;
 await listPick.selectOption("BODY_TEMPERATURE");await page.getByText("VALUE OF PATIENT B",{exact:true}).waitFor();assert.equal(await old.count(),0);assertions++;

 // A recording in progress holds the patient: nothing can be changed until it is answered, and every step goes to the same patient and visit.
 await button("Change patient").click();await choosePatient("obs",A);assert.equal(await page.getByText("VALUE OF PATIENT B",{exact:true}).count(),0);await chooseVisit("obs",EA);await captureReady();await single();
 await code.fill("SYNTHETIC");await value.fill("12");await field("Unit").fill("UNIT");await page.getByRole("form",{name:"One observation",exact:true}).getByLabel(/^Measurement time/).first().fill("2026-11-29T01:00");
 const record=async()=>{await button("Record observation").click();const asked=page.locator("dialog[open]");await asked.waitFor();await asked.getByRole("button",{name:"Record",exact:true}).click();};
 postHold=defer();await record();await page.locator('[data-clinical-status="saving"]').waitFor({state:"attached"});
 assert.equal(await button("Change patient").isDisabled(),true);assert.equal(await button("Change visit").isDisabled(),true);assert.equal(await value.isDisabled(),true);
 postHold.resolve();postHold=null;await page.locator('[data-clinical-status="done"]').waitFor({state:"attached"});
 assert.equal(commands.length,3);assert.ok(commands.every(c=>c.path.includes(`/${A}/${EA}/`)));assert.deepEqual(commands.map(c=>c.body.expectedRevision),[1,2,3]);assertions++;
 for(const lostStep of ["observation.capture_numeric","observation.attach_source"]){
  const start=commands.length,priorReceipts=receipts.size;
  loseReceiptFor=lostStep;
  await value.fill("13");
  await record();
  await page.locator('[data-clinical-status="uncertain"]').waitFor({state:"attached"});
  assert.equal(await value.isDisabled(),true);
  await button("Retry this submission").click();
  await page.locator('[data-clinical-status="done"]').waitFor({state:"attached"});
  const sent=commands.slice(start).map(c=>c.body);
  const repeated=sent.filter(c=>c.operation===lostStep);
  assert.equal(repeated.length,2);assert.deepEqual(repeated[0],repeated[1]);
  assert.equal(new Set(sent.map(c=>c.inputs.observationId)).size,1);
  assert.equal(new Set(sent.map(c=>c.commandId)).size,3);
  assert.equal(receipts.size-priorReceipts,3);
  assert.ok(commands.slice(start).every(c=>c.path.includes(`/${A}/${EA}/`)));
  assert.equal(await value.inputValue(),"");assertions++;
 }
 await listPick.selectOption("HEART_RATE");
 declineOperation="observation.attach_source";
 await value.fill("14");
 await record();
 await page.locator('[data-clinical-status="partial"]').waitFor({state:"attached"});
 assert.equal(await value.inputValue(),"");
 assert.equal(await button("Record observation").isDisabled(),true);
 assert.equal(await listPick.inputValue(),"SYNTHETIC");assertions++;
 declineOperation=null;
 // The session ends: the next read takes the recorded readings off the page; the form and what is typed stay for the same person.
 await old.waitFor();await value.fill("15");deny=401;await listPick.selectOption("BODY_TEMPERATURE");await page.locator('[data-clinical-status="login"]').waitFor({state:"attached"});
 assert.equal(await value.inputValue(),"15");assert.equal(await old.count(),0);assertions++;

 // Verification and correction: both lists stay on the page, a value is picked from the recorded ones.
 const lifecycleReady=()=>page.locator('[data-m06-lifecycle-status="ready"]').waitFor({state:"attached"});
 const reason=field("Reason (required to reject or request a recheck)"),corrected=field("Corrected value"),pickMeasure=()=>page.locator("main select, #root select").filter({has:page.locator('option[value="HEART_RATE"]')}).first();
 const pickRow=async()=>{await pickMeasure().selectOption("HEART_RATE");await button("Choose").first().click();await page.getByText("History of this value",{exact:true}).waitFor();await lifecycleReady();};
 deny=0;await page.evaluate(()=>window.__screen("verify"));await choosePatient("obsl",A);await chooseVisit("obsl",EA);await lifecycleReady();await pickRow();await old.first().waitFor();await reason.fill("SYNTHETIC REASON");
 await page.locator("#obsl-patient").selectOption(B);await discard();await page.waitForFunction(b=>document.querySelector("#obsl-patient").value===b,B);assert.equal(await old.count(),0);assert.equal(await reason.count(),0);assertions++;
 await lifecycleReady();assert.equal(await page.locator("#obsl-encounter").inputValue(),EB);assert.equal(await pickMeasure().inputValue(),"");await pickRow();assert.equal(await reason.inputValue(),"");assert.equal(await old.count(),0);assert.ok(await page.getByText("VALUE OF PATIENT B",{exact:true}).count()>0);assertions++;
 deny=403;await button("Choose").first().click();await page.locator('[data-m06-lifecycle-status="denied"]').waitFor({state:"attached"});assert.equal(await reason.count(),0);assert.equal(await page.getByText("VALUE OF PATIENT B",{exact:true}).count(),0);assert.equal(await page.locator("#obsl-patient").inputValue(),"");assertions++;
 deny=0;await page.evaluate(()=>window.__screen("correct"));await choosePatient("obsl",A);await chooseVisit("obsl",EA);await lifecycleReady();await pickRow();await corrected.fill("SYNTHETIC UNSAVED");
 await page.locator("#obsl-patient").selectOption(B);await discard();await page.waitForFunction(b=>document.querySelector("#obsl-patient").value===b,B);assert.equal(await corrected.count(),0);assert.equal(await old.count(),0);assertions++;
 assert.deepEqual(nativeDialogs,[],"the page asks in its own dialog");
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"synthetic_API_real_React_Chrome_M06_context_only",assertions,syntheticCommands:commands.length,liveClinicalIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
