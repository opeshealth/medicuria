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
 await new Promise((ok,fail)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js",".mjs"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react,"react-dom":dom}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(err,stats)=>err||stats.hasErrors()?fail(err||Error(stats.toString({all:false,errors:true}))):ok()));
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
  if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:'<div id="root"></div><script src="/bundle.js"></script>'});
  if(u.pathname==="/bundle.js")return route.fulfill({contentType:"application/javascript",body:bundle});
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
 const shows=async text=>page.getByText(text,{exact:true}).first().waitFor();
 await page.goto("https://fixture.test/");await button("Open my follow-up worklist").click();
 await button("Review").click();await shows("Policy required");
 assert.equal(await page.getByLabel("Due date and time (UTC)").inputValue(),"");
 await page.getByLabel("Due date and time (UTC)").fill("2030-01-02T08:00");await page.getByLabel("Approved policy reference and version").fill("SYN-APPROVAL-V3");
 await button("Record approved deadline").click();await shows("Action recorded.");
 assert.equal(posts.at(-1)[1].dueAt,"2030-01-02T08:00:00.000Z");
 await page.getByLabel("Receiving clinician",{exact:true}).selectOption(other);await button("Offer handoff").click();
 await page.getByText(/Offer pending.*Receiving doctor/).waitFor();
 // The item opens in front of the worklist: close it before using the tabs behind it.
 await page.keyboard.press("Escape");await button("Offered to me").click();await shows("No items in this view.");
 mine=false;await button("Refresh worklist").click();await button("Review").click();
 assert.equal(await button("Record follow-up").count(),0);
 await button("Decline offer").click();await shows("No items in this view.");
 mine=true;await button("Assigned to me").click();await button("Review").click();await page.getByLabel("Receiving clinician",{exact:true}).selectOption(other);await button("Offer handoff").click();await page.getByText(/Offer pending.*Receiving doctor/).waitFor();
 mine=false;await page.keyboard.press("Escape");await button("Offered to me").click();await button("Review").click();await button("Accept responsibility").click();
 // The question is asked in the dialog's own bar (no second modal): answer it there.
 await page.locator("[data-in-front-question]").getByRole("button",{name:"Accept responsibility",exact:true}).click();await shows("No items in this view.");
 await button("Overdue").click();await button("Review").click();await page.getByLabel("Contact outcome").selectOption("ESCALATED");
 conflict=true;await button("Record follow-up").click();await page.getByText(/This item changed/).waitFor();
 await button("Record follow-up").click();await page.getByText(/Last follow-up.*Escalated/).waitFor();
 failRead=true;await page.keyboard.press("Escape");await button("Refresh worklist").click();await page.getByRole("alert").waitFor();assert.equal(await button("Record follow-up").count(),0);
 failRead=false;deniedDirectory=true;await page.reload();await button("Open my follow-up worklist").click();await button("Review").click();await shows("The facility practitioner directory is unavailable to this session.");
 assert.ok(await button("Offer handoff").isDisabled());assert.ok(await page.getByLabel("Contact outcome").isEnabled());
 await page.goto("https://fixture.test/?fr");await button("Ouvrir ma liste de suivi").click();await button("Examiner").click();await page.getByLabel("Issue du contact").waitFor();
 assert.deepEqual(posts.map(p=>p[0]),["plan","offer","decline","offer","accept","chase","chase"]);assert.deepEqual(errors,[]);
 console.log("PASS real Chromium: empty deadline, UTC plan, named offer, decline/redirect, accepted handoff, scoped controls, overdue, stale refresh, escalation, unread queue, directory refusal, French workbench");
} finally {if(browser)await browser.close();await rm(temporary,{recursive:true,force:true});}
