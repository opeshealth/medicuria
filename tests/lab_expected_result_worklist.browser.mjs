/** Real React and Chromium with same-origin synthetic gateway responses. The real API/database is exercised by LabHttpPgIntegrationTest. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";

const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-expected-work-"));
const source=path.join(root,"apps/web/components/lab/ExpectedResultWorklist.tsx");
const wp=path.join(root,"apps/web");
const react=path.dirname(require.resolve("react/package.json",{paths:[wp]})),dom=path.dirname(require.resolve("react-dom/package.json",{paths:[wp]}));
let browser;
try {
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(s){return ts.transpileModule(s,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;};`);
 await writeFile(css,'module.exports=()=> "export default {};";');
 await writeFile(entry,`import React from "react";import{createRoot}from"react-dom/client";import{ExpectedResultWorklist}from ${JSON.stringify(source)};createRoot(document.getElementById("root")).render(<ExpectedResultWorklist lang={new URLSearchParams(location.search).has("fr")?"fr":"en"}/>);`);
 await new Promise((ok,fail)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js",".mjs"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react,"react-dom":dom}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(err,stats)=>err||stats.hasErrors()?fail(err||Error(stats.toString({all:false,errors:true}))):ok()));
 const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const page=await browser.newPage();page.setDefaultTimeout(6000);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const sender=randomUUID(),other=randomUUID(),p=randomUUID(),id=randomUUID(),op=randomUUID();
 let mine=true,deniedDirectory=false,failRead=false,conflict=false;
 let row={itemId:id,orderId:op,patientId:p,testCode:"SYN-TRACE",ownerId:sender,offeredTo:null,revision:0,dueAt:null,policyRef:null,timing:"POLICY_REQUIRED",lastChaseOutcome:null,lastChasedAt:null};
 const posts=[];
 await page.route("https://fixture.test/**",async route=>{
  const u=new URL(route.request().url()),method=route.request().method(),j=(status,data)=>route.fulfill({status,json:data});
  if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><script>window.process={env:{}}</script><div id="root"></div><script src="/bundle.js"></script>'});
  if(u.pathname==="/bundle.js")return route.fulfill({contentType:"application/javascript",body:bundle});
  // The clock of the hospital comes from its profile; the machine that runs this test may stand in another zone.
  if(u.pathname==="/api/operations/proxy/M29/facility-profile/display")return j(200,{configured:false,timeZone:"Africa/Douala",values:{}});
  if(u.pathname.includes("/registry/proxy/read/"))return j(200,{patientId:p,legalName:"Synthetic patient"});
  if(u.pathname.endsWith("/practitioners/all"))return deniedDirectory?j(403,{code:"permission_denied"}):j(200,{practitioners:[{practitionerId:sender,displayName:"Sending doctor"},{practitionerId:other,displayName:"Receiving doctor"}]});
  if(!u.pathname.includes("/api/lab/proxy/expected-results/"))return j(404,{code:"not_found"});
  const end=u.pathname.split("/").at(-1),actor=mine?sender:other;
  if(method==="GET"){
   if(failRead)return j(503,{code:"unavailable"});
   const relationship=actor===row.ownerId?"OWNER":actor===row.offeredTo?"OFFERED":null;
   const visible=relationship&&(end==="overdue"?row.timing==="OVERDUE":end==="assigned"?relationship==="OWNER":end==="offered"&&relationship==="OFFERED");
   return j(200,{items:visible?[{...row,relationship}]:[]});
  }
  const body=route.request().postDataJSON();
  assert.ok(body.commandId);assert.equal(row.revision,body.revision);posts.push([end,body]);
  if(conflict){conflict=false;row.revision++;return j(409,{code:"conflict"});}
  if(end==="plan"){row.dueAt=body.dueAt;row.policyRef=body.policyRef;row.timing="OVERDUE";}
  if(end==="offer")row.offeredTo=body.recipientId;
  if(end==="accept"){row.ownerId=actor;row.offeredTo=null;}
  if(end==="decline")row.offeredTo=null;
  if(end==="chase"){row.lastChaseOutcome=body.outcome;row.lastChasedAt="2030-01-02T09:00:00Z";}
  row.revision++;
  return j(201,{id,replay:false});
 });
 const button=name=>page.getByRole("button",{name,exact:true});
 const tab=name=>page.getByRole("tab",{name:new RegExp("^"+name)});
 const shows=async text=>page.getByText(text,{exact:true}).first().waitFor();
 const dialog=()=>page.locator("dialog[open]");
 /** Row actions open the item in front of the list; the item is closed before the list behind it is used. */
 const act=async name=>{await page.getByRole("row").filter({hasText:"SYN-TRACE"}).getByRole("button",{name:new RegExp("^"+name)}).click();await dialog().waitFor();};
 const inside=name=>dialog().getByRole("button",{name,exact:true});
 const close=async()=>{if(!await dialog().count())return;await page.keyboard.press("Escape");await page.waitForTimeout(60);if(await dialog().count()){const leave=dialog().getByRole("button",{name:/^(Discard|Abandonner)/});if(await leave.count())await leave.first().click();}await dialog().waitFor({state:"detached"});};
 await page.goto("https://fixture.test/");await shows("No due date");
 await act("Set due date");assert.equal(await inside("Record due date").isDisabled(),true,"no deadline is suggested");
 await page.locator("#lab-expected-policy").fill("SYN-APPROVAL-V3");assert.equal(await inside("Record due date").isDisabled(),true,"the policy alone is not enough");
 await page.locator("#lab-expected-due").fill("02/01/2030 08:00");await page.locator("#lab-expected-policy").focus();
 await inside("Record due date").click();await shows("Saved.");
 // The hospital's clock is Africa/Douala (one hour ahead of UTC): 08:00 there is 07:00 UTC.
 assert.equal(posts.at(-1)[1].dueAt,"2030-01-02T07:00:00.000Z");assert.equal(posts.at(-1)[1].policyRef,"SYN-APPROVAL-V3");await close();
 const offer=async()=>{await act("Hand over");await dialog().getByLabel(/^Receiving clinician/).selectOption(other);await inside("Offer hand-over").click();await dialog().getByText("Offered to",{exact:true}).waitFor();assert.ok((await dialog().innerText()).includes("Receiving doctor"));await close();};
 await offer();await tab("Offered to me").click();await shows("Nothing waiting here.");
 mine=false;await button("Refresh list").click();
 const answerOffer=async()=>{await page.getByRole("row").filter({hasText:"SYN-TRACE"}).getByRole("button").first().click();await dialog().waitFor();};
 await answerOffer();assert.equal(await inside("Record follow-up").count(),0);assert.equal(await inside("Offer hand-over").count(),0);
 await inside("Decline").click();await shows("Nothing waiting here.");await close();
 mine=true;await tab("Assigned to me").click();await button("Refresh list").click();await offer();
 mine=false;await tab("Offered to me").click();await button("Refresh list").click();await answerOffer();await inside("Accept responsibility").click();
 // The question is asked in the dialog's own bar (no second modal): answer it there.
 await page.locator("[data-in-front-question]").getByRole("button",{name:"Accept responsibility",exact:true}).click();await shows("Nothing waiting here.");await close();
 await tab("Overdue").click();await act("Record follow-up");assert.equal(await inside("Record follow-up").isDisabled(),true);await dialog().getByLabel(/^What happened/).selectOption("ESCALATED");
 conflict=true;await inside("Record follow-up").click();await page.getByText(/This item changed/).first().waitFor();
 if(!await dialog().count())await act("Record follow-up");
 await dialog().getByLabel(/^What happened/).selectOption("ESCALATED");await inside("Record follow-up").click();await page.getByText(/Escalated ·/).first().waitFor();
 failRead=true;await close();await button("Refresh list").click();await page.getByText(/could not be (loaded|refreshed)/).first().waitFor();
 failRead=false;deniedDirectory=true;await page.reload();await act("Hand over");await shows("The list of clinicians could not be read, so a hand-over cannot be offered.");
 assert.ok(await inside("Offer hand-over").isDisabled());await close();await act("Record follow-up");assert.ok(await dialog().getByLabel(/^What happened/).isEnabled());
 await page.goto("https://fixture.test/?fr");await act("Noter un suivi");await dialog().getByLabel(/^Ce qui s’est passé/).waitFor();
 assert.deepEqual(posts.map(p=>p[0]),["plan","offer","decline","offer","accept","chase","chase"]);assert.deepEqual(errors,[]);
 console.log("PASS real Chromium: empty deadline, hospital-time plan stored in UTC, named offer, decline/redirect, accepted handoff, scoped controls, overdue, stale refresh, escalation, unread queue, directory refusal, French workbench");
} finally {if(browser)await browser.close();await rm(temporary,{recursive:true,force:true});}
