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
let browser,assertions=0,deny=0,listHold=null,postHold=null;const commands=[],errors=[];let revision=1;
const receipts=new Map();let loseReceiptFor=null,declineOperation=null;
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,'module.exports=function(){return "export default {};";};');await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=props=>React.createElement("a",props);`);
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import Capture from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationCapture.tsx"))};import {ObservationVerification,ObservationCorrection} from ${JSON.stringify(path.join(root,"apps/web/components/observations/ObservationLifecycle.tsx"))};function Fixture(){const [screen,setScreen]=useState("capture");window.__screen=setScreen;return screen==="capture"?<Capture key={screen}/>:screen==="verify"?<ObservationVerification key={screen}/>:<ObservationCorrection key={screen}/>;}createRoot(document.getElementById("root")).render(<Fixture/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});const context=await browser.newContext(),page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));page.on("dialog",dialog=>dialog.accept());
 const reply=(route,status,data)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(data)});
 await page.route("https://fixture.invalid/**",async route=>{
 const req=route.request(),url=new URL(req.url());if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'});return;}
 if(url.pathname==="/api/registry/proxy/page"){await reply(route,200,{items:[A,B].map(patientId=>({patientId,identityStatus:"VERIFIED"}))});return;}
 if(url.pathname.startsWith("/api/registry/proxy/read/")){await reply(route,200,{legalName:"SYNTHETIC",dateOfBirth:null});return;}
 if(url.pathname.includes("encounter-worklist-patient/")){const id=url.pathname.split("/").pop();await reply(route,200,{items:[{patientId:id,encounterId:id===A?EA:EB,stage:"ACTIVE",revision:1}]});return;}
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
 if(url.pathname.includes("/lineage")){await reply(route,200,{patientId,encounterId,data:{lineage:[{id:O,code:"SYNTHETIC",value:"OLD PRIVATE VALUE",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING",replaces:null}]}});return;}
 if(url.pathname.endsWith("/observations")){const hold=listHold;if(hold)await hold.promise;await reply(route,200,{patientId,encounterId,data:{observations:[{id:O,code:"SYNTHETIC",value:"OLD PRIVATE VALUE",unit:"UNIT",measuredAt:"2026-11-29T00:00:00Z",status:"PENDING"}]}});return;}
 await reply(route,404,{error:"fixture_missing"});
 });
 await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 const select=async(prefix,patient,encounter)=>{await page.locator(`#${prefix}-patient option[value="${patient}"]`).waitFor({state:"attached"});await page.locator(`#${prefix}-patient`).selectOption(patient);await page.locator(`#${prefix}-encounter option[value="${encounter}"]`).waitFor({state:"attached"});await page.locator(`#${prefix}-encounter`).selectOption(encounter);await page.getByRole("button",{name:"Load encounter",exact:true}).click();};
 await select("obs",A,EA);await page.getByLabel("Value",{exact:true}).fill("SYNTHETIC OLD INPUT");await page.getByLabel("Observation code",{exact:true}).fill("SYNTHETIC");await page.locator("#obs-patient").selectOption(B);assert.equal(await page.getByLabel("Value",{exact:true}).count(),0);assert.equal(commands.length,0);assertions++;
 await page.locator(`#obs-encounter option[value="${EB}"]`).waitFor({state:"attached"});await page.locator("#obs-encounter").selectOption(EB);await page.getByRole("button",{name:"Load encounter",exact:true}).click();await page.getByLabel("Value",{exact:true}).waitFor();assert.equal(await page.getByLabel("Value",{exact:true}).inputValue(),"");assert.equal(await page.getByLabel("Observation code",{exact:true}).inputValue(),"");assertions++;
 await page.locator("#ob-list-code").fill("SYNTHETIC");listHold=defer();await page.getByRole("button",{name:"Show recorded observations",exact:true}).click();await page.locator("#obs-patient").selectOption(A);listHold.resolve();listHold=null;await page.waitForTimeout(100);assert.equal(await page.getByText("OLD PRIVATE VALUE",{exact:true}).count(),0);assertions++;
 await page.locator(`#obs-encounter option[value="${EA}"]`).waitFor({state:"attached"});await page.locator("#obs-encounter").selectOption(EA);await page.getByRole("button",{name:"Load encounter",exact:true}).click();await page.getByLabel("Observation code",{exact:true}).fill("SYNTHETIC");await page.getByLabel("Value",{exact:true}).fill("12");await page.getByLabel("Unit",{exact:true}).fill("UNIT");await page.getByLabel("Measurement time",{exact:true}).fill("2026-11-29T01:00");postHold=defer();await page.getByRole("button",{name:"Record observation",exact:true}).click();await page.waitForFunction(()=>document.querySelector("fieldset").disabled);assert.equal(await page.locator("#obs-patient").isDisabled(),true);assert.equal(await page.getByLabel("Value",{exact:true}).isDisabled(),true);postHold.resolve();postHold=null;await page.locator('[data-clinical-status="done"]').waitFor();assert.equal(commands.length,3);assert.ok(commands.every(c=>c.path.includes(`/${A}/${EA}/`)));assert.deepEqual(commands.map(c=>c.body.expectedRevision),[1,2,3]);assertions++;
 for(const lostStep of ["observation.capture_numeric","observation.attach_source"]){
  const start=commands.length,priorReceipts=receipts.size;
  loseReceiptFor=lostStep;
  await page.getByLabel("Value",{exact:true}).fill("13");
  await page.getByRole("button",{name:"Record observation",exact:true}).click();
  await page.locator('[data-clinical-status="uncertain"]').waitFor();
  assert.equal(await page.getByLabel("Value",{exact:true}).isDisabled(),true);
  await page.getByRole("button",{name:"Load encounter",exact:true}).click();
  await page.getByRole("button",{name:"Retry this submission",exact:true}).click();
  await page.locator('[data-clinical-status="done"]').waitFor();
  const sent=commands.slice(start).map(c=>c.body);
  const repeated=sent.filter(c=>c.operation===lostStep);
  assert.equal(repeated.length,2);assert.deepEqual(repeated[0],repeated[1]);
  assert.equal(new Set(sent.map(c=>c.inputs.observationId)).size,1);
  assert.equal(new Set(sent.map(c=>c.commandId)).size,3);
  assert.equal(receipts.size-priorReceipts,3);
  assert.equal(await page.getByLabel("Value",{exact:true}).inputValue(),"");assertions++;
 }
 declineOperation="observation.attach_source";
 await page.getByLabel("Value",{exact:true}).fill("14");
 await page.getByRole("button",{name:"Record observation",exact:true}).click();
 await page.locator('[data-clinical-status="partial"]').waitFor();
 assert.equal(await page.getByLabel("Value",{exact:true}).inputValue(),"");
 assert.equal(await page.getByRole("button",{name:"Record observation",exact:true}).isDisabled(),true);
 assert.equal(await page.locator("#ob-list-code").inputValue(),"SYNTHETIC");assertions++;
 declineOperation=null;
 deny=401;await page.getByRole("button",{name:"Load encounter",exact:true}).click();await page.locator('[data-clinical-status="login"]').waitFor();assert.equal(await page.getByLabel("Value",{exact:true}).count(),0);assert.equal(await page.locator("#obs-patient").inputValue(),"");assertions++;
 deny=0;await page.evaluate(()=>window.__screen("verify"));await select("obsl",A,EA);await page.getByLabel("Observation UUID",{exact:true}).fill(O);await page.getByRole("button",{name:"Inspect observation",exact:true}).click();await page.getByText("OLD PRIVATE VALUE",{exact:true}).waitFor();await page.getByLabel("Reason (required to reject or request a recheck)",{exact:true}).fill("SYNTHETIC REASON");await page.locator("#obsl-patient").selectOption(B);assert.equal(await page.getByText("OLD PRIVATE VALUE",{exact:true}).count(),0);assert.equal(await page.getByLabel("Observation UUID",{exact:true}).count(),0);assertions++;
 await page.locator(`#obsl-encounter option[value="${EB}"]`).waitFor({state:"attached"});await page.locator("#obsl-encounter").selectOption(EB);await page.getByRole("button",{name:"Load encounter",exact:true}).click();await page.getByLabel("Observation UUID",{exact:true}).waitFor();assert.equal(await page.getByLabel("Observation UUID",{exact:true}).inputValue(),"");assert.equal(await page.getByLabel("Reason (required to reject or request a recheck)",{exact:true}).inputValue(),"");assertions++;
 deny=403;await page.getByRole("button",{name:"Load encounter",exact:true}).click();await page.locator('[data-m06-lifecycle-status="denied"]').waitFor();assert.equal(await page.getByLabel("Observation UUID",{exact:true}).count(),0);assert.equal(await page.locator("#obsl-patient").inputValue(),"");assertions++;
 deny=0;await page.evaluate(()=>window.__screen("correct"));await select("obsl",A,EA);await page.getByLabel("Original observation UUID",{exact:true}).fill(O);await page.getByRole("button",{name:"Inspect observation",exact:true}).click();await page.getByLabel("Corrected value",{exact:true}).fill("SYNTHETIC UNSAVED");await page.locator("#obsl-patient").selectOption(B);assert.equal(await page.getByLabel("Corrected value",{exact:true}).count(),0);assert.equal(await page.getByText("OLD PRIVATE VALUE",{exact:true}).count(),0);assertions++;
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"synthetic_API_real_React_Chrome_M06_context_only",assertions,syntheticCommands:commands.length,liveClinicalIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
