/* Real React editor in Chrome with explicitly synthetic same-origin API fixtures.
 * This verifies client persistence/error/race behavior, not live hospital integration. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:http";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {M05_ROUTE} from "../apps/web/lib/clinical-notes-and-diagnoses/task-context.ts";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m05-handoff-"));
const source=path.join(root,"apps/web/components/notes/NoteWorkbench.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");
const P="11111111-1111-4111-8111-111111111111",P2="22222222-2222-4222-8222-222222222222",E="33333333-3333-4333-8333-333333333333",N="44444444-4444-4444-8444-444444444444",REVIEWER="55555555-5555-4555-8555-555555555555";
/** The hospital patient numbers the registry gives with a patient; the banner shows these, never a piece of the internal reference. */
const NUMBERS={[P]:"SPH-0000001",[P2]:"SPH-0000002"};
let assertions=0,server,browser;
const pass=()=>{assertions++;};
const fresh=()=>({revision:1,notes:new Map([[N,{id:N,status:"DRAFT",author:REVIEWER,title:"Synthetic stored title",body:"Synthetic stored body",confidential:false,signer:null,signedAt:null,cosignPending:false,sections:{history:"Synthetic stored history",assessment:"Synthetic stored assessment"}}]]),commands:[],ledger:new Map(),nextStatus:0,invalidRevision:false,failAfterCommit:false,noteReadStatus:0,summaryReadStatus:0,concurrentReadWrite:false,commandHold:null,readHold:null});
let fixture=fresh();
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const reply=(res,status,value)=>{if(res.destroyed)return;res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){if(props["data-m05-target"]&&window.__handoffHandlers)window.__handoffHandlers[props["data-m05-target"]]=props.onClick;return React.createElement("a",props,children);};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import NoteWorkbench from ${JSON.stringify(source)};import {M05TaskLinks} from ${JSON.stringify(path.join(root,"apps/web/components/notes/M05TaskLinks.tsx"))};import * as taskContext from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/task-context.ts"))};window.__handoffHandlers={};window.__taskContext=taskContext;taskContext.handOff({patient:${JSON.stringify(P)},encounter:${JSON.stringify(E)},note:${JSON.stringify(N)}});createRoot(document.getElementById("root")).render(<React.StrictMode><NoteWorkbench screen="M05-S02"/><M05TaskLinks from="M05-S01" targets={["M05-S02"]} ctx={{patient:${JSON.stringify(P)},encounter:${JSON.stringify(E)},note:${JSON.stringify(N)}}} lang="en" dirty={true}/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,"http://localhost");
   if(url.pathname==="/"){res.setHeader("content-type","text/html");res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M05 regression fixture</title><link rel="stylesheet" href="/styles.css"></head><body><a id="synthetic-shell-link" href="/shell-target">Synthetic shell navigation</a><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
   if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
   if(url.pathname==="/styles.css"){res.setHeader("content-type","text/css");res.end(await readFile(path.join(root,"apps/web/components/notes/note-workbench.css")));return;}
   if(url.pathname==="/api/registry/proxy/page"){reply(res,200,{items:[P,P2].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:"VERIFIED"}))});return;}
   if(url.pathname.startsWith("/api/registry/proxy/read/")){const patientId=url.pathname.split("/").at(-1);reply(res,200,{patientId,patientNumber:NUMBERS[patientId],legalName:"SYNTHETIC PATIENT",dateOfBirth:null});return;}
   if(url.pathname.startsWith("/api/beds/proxy/encounter-worklist-patient/")){reply(res,200,{items:[{patientId:P,encounterId:E,stage:"ACTIVE",revision:fixture.revision,startedAt:null,updatedAt:"2026-11-28T00:00:00Z"}]});return;}
   const base=`/api/clinical/longitudinal/${P}/${E}`;
   if(url.pathname===base+"/note-index"){
    const notes=[...fixture.notes.values()].map(({id,status,title,confidential,parent=null})=>({id,status,title,confidential,parent}));
    reply(res,200,{resource:"note-index",patientId:P,encounterId:E,data:{notes,nextId:null}});return;
   }
   if(req.method==="GET"&&(url.pathname===base+"/summary"||url.pathname.startsWith(base+"/notes/"))){
    const hold=fixture.readHold;if(hold)await hold.promise;
    if(url.pathname.endsWith("/summary")){if(fixture.summaryReadStatus){const status=fixture.summaryReadStatus;fixture.summaryReadStatus=0;reply(res,status,{error:"synthetic_summary_failure"});return;}reply(res,200,{patientId:P,encounterId:E,data:{revision:fixture.revision}});return;}
    if(fixture.noteReadStatus){const status=fixture.noteReadStatus;fixture.noteReadStatus=0;reply(res,status,{error:"synthetic_readback_failure"});return;}
    const note=fixture.notes.get(url.pathname.split("/").at(-1));const snapshot=note?structuredClone(note):null;if(fixture.concurrentReadWrite&&note){fixture.concurrentReadWrite=false;note.body="Synthetic concurrent server text";fixture.revision++;}reply(res,note?200:404,note?{patientId:P,encounterId:E,data:snapshot}:{error:"synthetic_not_found"});return;
   }
   if(req.method==="POST"&&url.pathname===base+"/commands"){
    let raw="";for await(const chunk of req)raw+=chunk;
    const command=JSON.parse(raw);fixture.commands.push(command);
    const prior=fixture.ledger.get(command.commandId);
    if(prior){if(JSON.stringify(prior.command)!==JSON.stringify(command)){reply(res,409,{error:"synthetic_idempotency_mismatch"});return;}reply(res,200,{revision:prior.revision});return;}
    const hold=fixture.commandHold;if(hold)await hold.promise;
    if(fixture.nextStatus){const status=fixture.nextStatus;fixture.nextStatus=0;reply(res,status,{error:"synthetic_controlled_failure"});return;}
    if(fixture.invalidRevision){const value=typeof fixture.invalidRevision==="object"?fixture.invalidRevision.value:null;fixture.invalidRevision=false;reply(res,200,{revision:value});return;}
    if(command.expectedRevision!==fixture.revision){reply(res,409,{error:"synthetic_revision_conflict"});return;}
    const inputs=command.inputs;
    if(command.operation==="note.create_draft"||command.operation==="note.start_amendment")fixture.notes.set(inputs.noteId,{id:inputs.noteId,status:"DRAFT",author:REVIEWER,title:"Synthetic new draft",body:"",confidential:false,signer:null,signedAt:null,cosignPending:false,sections:{}});
    const note=fixture.notes.get(inputs.noteId);
    if(!note){reply(res,404,{error:"synthetic_not_found"});return;}
    if(command.operation==="note.title_draft")note.title=inputs.title;
    if(command.operation==="note.write_draft"||command.operation==="note.update_amendment")note.body=inputs.body;
    if(command.operation==="note.set_section")note.sections[inputs.section]=inputs.text;
    if(command.operation==="note.remove_section")delete note.sections[inputs.section];
    if(command.operation==="note.request_review")note.status="REVIEW";
    fixture.revision++;fixture.ledger.set(command.commandId,{command:structuredClone(command),revision:fixture.revision});
    if(fixture.failAfterCommit){fixture.failAfterCommit=false;reply(res,503,{error:"synthetic_commit_with_lost_acknowledgement"});return;}
    reply(res,200,{revision:fixture.revision});return;
   }
   reply(res,404,{error:"synthetic_fixture_route_unavailable"});
  }catch{reply(res,500,{error:"synthetic_fixture_error"});}
 });
 server.listen(0,"127.0.0.1");await once(server,"listening");
 const transport=`http://127.0.0.1:${server.address().port}`,origin="https://note-handoff.fixture";
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext();
 await context.route(origin+"/**",async route=>{const url=new URL(route.request().url());const response=await route.fetch({url:transport+url.pathname+url.search});await route.fulfill({response});});
 // The confirmed link leaves the page by its plain address. The answer 204 keeps this document open, so what was handed over can still be read.
 const target=M05_ROUTE("M05-S02"),left=[];
 await context.route(origin+target,route=>{left.push(route.request().url());return route.fulfill({status:204});});
 await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-a",url:origin,secure:true,sameSite:"Strict"}]);
 const page=await context.newPage();const clientErrors=[];page.on("pageerror",error=>clientErrors.push(error.message));
 await page.goto(origin+"/");await page.locator('[data-clinical-status="ready"]').waitFor({state:"attached"});
 // A patient handed over is shown at once in the banner, with the record number and the visit; the two lists appear only after Change patient.
 await page.locator('[data-patient-context="note"]').getByText(NUMBERS[P]).waitFor();
 const banner=(await page.locator('[data-patient-context="note"]').innerText()).toLowerCase();
 assert.ok(banner.includes("synthetic patient"),"the banner names the handed-over patient");assert.ok(!banner.includes(P.slice(0,8)),"no piece of the internal patient reference");assert.ok(banner.includes(E.slice(0,8)),"the banner names the handed-over visit");
 assert.equal(await page.locator("#note-id").inputValue(),N);
 assert.equal(await page.getByLabel("Title",{exact:true}).inputValue(),"Synthetic stored title");pass();
 assert.equal(await page.evaluate(()=>window.__taskContext.takeContext()),null,"actual takeContext consumed the handoff once under StrictMode");
 assert.equal(await page.evaluate(()=>sessionStorage.getItem(window.__taskContext.M05_CONTEXT_KEY)),null,"handoff never persists identifiers");pass();
 const outcome=await page.evaluate(async({P,P2,E,N})=>{
  const api=window.__taskContext,prior={patient:P2,encounter:E};let browserPrompts=0,prevented=0;window.confirm=()=>{browserPrompts++;return false;};
  // The page asks in its own dialog (confirmAccessible): Keep editing first, Discard and continue second.
  const asking=()=>[...document.querySelectorAll("dialog[open]")],settle=()=>new Promise(done=>setTimeout(done,0));
  const same=()=>JSON.stringify(api.takeContext())===JSON.stringify(prior);
  const handler=window.__handoffHandlers["M05-S02"];
  const primary={currentTarget:document.querySelector("a[data-m05-target=\"M05-S02\"]")??document.createElement("a"),button:0,defaultPrevented:false,ctrlKey:false,metaKey:false,shiftKey:false,altKey:false,preventDefault(){prevented++;}};
  const unchanged=[];
  for(const modifier of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{button:2},{defaultPrevented:true}]){if(!api.handOff(prior))throw Error("Missing synthetic session");handler({...primary,...modifier});await settle();unchanged.push(same());}
  const modifiedPrompts=asking().length,modifiedPrevented=prevented;
  const answer=async word=>{
   const open=asking();if(open.length!==1)throw Error("Expected one question, found "+open.length);
   const words=open[0].textContent,button=[...open[0].querySelectorAll("button")].find(b=>b.textContent===word);
   if(!button)throw Error("No button "+word);
   button.click();await settle();return words;
  };
  // While the question is open, and after Keep editing, the earlier handoff stands.
  api.handOff(prior);handler(primary);await settle();const askedUnchanged=same();
  api.handOff(prior);const words=await answer("Keep editing");const cancelledUnchanged=same(),closedAfterCancel=asking().length===0;
  // Discard and continue replaces it with the patient, visit and note of this screen.
  api.handOff(prior);handler(primary);await settle();await answer("Discard and continue");const closedAfterConfirm=asking().length===0;
  const value=api.takeContext();const consumedAgain=api.takeContext();
  return {unchanged,modifiedPrompts,modifiedPrevented,askedUnchanged,cancelledUnchanged,closedAfterCancel,closedAfterConfirm,words,browserPrompts,prevented,value,consumedAgain};
 },{P,P2,E,N});
 assert.ok(outcome.unchanged.every(Boolean));assert.equal(outcome.modifiedPrompts,0);assert.equal(outcome.modifiedPrevented,0);pass();
 assert.equal(outcome.askedUnchanged,true);assert.equal(outcome.cancelledUnchanged,true);assert.equal(outcome.closedAfterCancel,true);assert.equal(outcome.closedAfterConfirm,true);
 assert.ok(outcome.words.includes("You have unsaved changes."),"the question says what would be lost");assert.equal(outcome.browserPrompts,0);
 // The link never moves by itself while there are changes; only the confirmed answer leaves, once, to the address without identifiers.
 assert.equal(outcome.prevented,2);for(let i=0;i<40&&!left.length;i++)await page.waitForTimeout(50);assert.deepEqual(left,[origin+target]);pass();
 assert.deepEqual(outcome.value,{patient:P,encounter:E,note:N});assert.equal(outcome.consumedAgain,null);pass();
 assert.equal(new URL(page.url()).search,"");assert.equal(new URL(page.url()).hash,"");assert.equal(fixture.commands.length,0);assert.deepEqual(clientErrors,[]);pass();
 console.log(JSON.stringify({qualification:"actual_React_development_StrictMode_real_Chrome_actual_M05_context_functions_controlled_HTTP",assertionGroups:assertions,modifiedClickCases:7,liveClinicalIntegration:false,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex")}));
 await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
