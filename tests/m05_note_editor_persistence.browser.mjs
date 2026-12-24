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

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m05-editor-"));
const source=path.join(root,"apps/web/components/notes/NoteWorkbench.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");
const P="11111111-1111-4111-8111-111111111111",P2="22222222-2222-4222-8222-222222222222",E="33333333-3333-4333-8333-333333333333",N="44444444-4444-4444-8444-444444444444",REVIEWER="55555555-5555-4555-8555-555555555555",COLLEAGUE="66666666-6666-4666-8666-666666666666";
let assertions=0,server,browser;
const pass=()=>{assertions++;};
const fresh=()=>({revision:1,notes:new Map([[N,{id:N,status:"DRAFT",author:REVIEWER,title:"Synthetic stored title",body:"Synthetic stored body",confidential:false,signer:null,signedAt:null,cosignPending:false,sections:{history:"Synthetic stored history",assessment:"Synthetic stored assessment"}}]]),commands:[],ledger:new Map(),nextStatus:0,invalidRevision:false,failAfterCommit:false,noteReadStatus:0,summaryReadStatus:0,concurrentReadWrite:false,commandHold:null,readHold:null,staffStatus:0});
let fixture=fresh();
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const reply=(res,status,value)=>{if(res.destroyed)return;res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import NoteWorkbench from ${JSON.stringify(source)};import {handOff} from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/task-context.ts"))};if(!handOff(${JSON.stringify({patient:"11111111-1111-4111-8111-111111111111",encounter:"33333333-3333-4333-8333-333333333333",note:"44444444-4444-4444-8444-444444444444"})}))throw Error("Synthetic note context not available");const originalFetch=window.fetch.bind(window);window.fetch=(url,options)=>originalFetch(url,window.__ignoreAbort&&options?{...options,signal:undefined}:options);const screen=new URLSearchParams(location.search).get("screen")==="M05-S05"?"M05-S05":"M05-S02";createRoot(document.getElementById("root")).render(<NoteWorkbench screen={screen}/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,"http://localhost");
   if(url.pathname==="/"){res.setHeader("content-type","text/html");res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M05 regression fixture</title><link rel="stylesheet" href="/styles.css"></head><body><a id="synthetic-shell-link" href="/shell-target">Synthetic shell navigation</a><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
   if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
   if(url.pathname==="/styles.css"){res.setHeader("content-type","text/css");res.end(await readFile(path.join(root,"apps/web/components/notes/note-workbench.css")));return;}
   if(url.pathname==="/api/diagnoses/proxy/practitioners/all"){if(fixture.staffStatus){reply(res,fixture.staffStatus,{error:"synthetic_staff_unavailable"});return;}reply(res,200,{practitioners:[{practitionerId:REVIEWER,displayName:"SYNTHETIC AUTHOR"},{practitionerId:COLLEAGUE,displayName:"SYNTHETIC COLLEAGUE"}]});return;}
   if(url.pathname==="/api/registry/proxy/page"){reply(res,200,{items:[{patientId:P,identityStatus:"VERIFIED"},{patientId:P2,identityStatus:"VERIFIED"}]});return;}
   if(url.pathname.startsWith("/api/registry/proxy/read/")){reply(res,200,{legalName:"SYNTHETIC PATIENT",dateOfBirth:null});return;}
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
    if(command.operation==="note.create_draft"||command.operation==="note.start_amendment")fixture.notes.set(inputs.noteId,{id:inputs.noteId,status:"DRAFT",author:REVIEWER,title:"Synthetic new draft",body:"",confidential:false,signer:null,signedAt:null,cosignPending:false,sections:{},...(inputs.parentId?{parent:inputs.parentId}:{})});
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
 const transport=`http://127.0.0.1:${server.address().port}`,origin="https://note-persistence.fixture";
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext();
 // Keep the real secure-cookie contract; only the synthetic HTTP transport is intercepted.
 await context.route(origin+"/**",async route=>{const url=new URL(route.request().url());const response=await route.fetch({url:transport+url.pathname+url.search});await route.fulfill({response});});
 await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-a",url:origin,secure:true,sameSite:"Strict"}]);
 const page=await context.newPage();const clientErrors=[];page.on("pageerror",error=>clientErrors.push(error.name+": "+error.message));
 // Native dialogs are now only the browser's own beforeunload prompt; every other question is the in-page <dialog> of the design kit.
 let nativeMode="accept",nativeDialogs=0;
 page.on("dialog",async dialog=>{nativeDialogs++;await(nativeMode==="dismiss"?dialog.dismiss():dialog.accept());});
 let dialogs=0;const navigationMessages=[];
 // In-page confirmation (ConfirmDialog or confirmAccessible): the last button confirms, the one before it cancels.
 const answer=async accept=>{
  const open=page.locator("dialog[open]");await open.waitFor();dialogs++;navigationMessages.push((await open.innerText()).trim());
  const buttons=open.locator("button");const n=await buttons.count();await buttons.nth(accept?n-1:n-2).click();await open.waitFor({state:"detached"}).catch(()=>{});
 };
 const noDialog=async()=>{await page.waitForTimeout(150);assert.equal(await page.locator("dialog[open]").count(),0,"no confirmation is asked");};
 const NOT_VERIFIED=[];
 const notVerified=(behaviour,reason)=>{NOT_VERIFIED.push({behaviour,reason});};
 // The status holder is empty (so hidden) once the note is ready: wait for it to exist, not to be visible.
 const ready=()=>page.locator('[data-clinical-status="ready"]').waitFor({state:"attached"});
 const phase=name=>page.locator(`[data-clinical-status="${name}"]`).waitFor({state:"attached"});
 // One toggle button named after the language it changes to: "Français" on the English page, "English" on the French page.
 const selectLanguage=async language=>{
  const editor=page.locator("section.syn-note");await editor.waitFor();
  if(await editor.getAttribute("lang")!==language)await editor.getByRole("button",{name:language==="en"?"English":"Français",exact:true}).click();
  await page.locator(`section.syn-note[lang="${language}"]`).waitFor();
 };
 const navigate=async(screen="M05-S02")=>{await page.goto(origin+"/?screen="+screen);await ready();};
 const open=async(screen="M05-S02")=>{await navigate(screen);await selectLanguage("en");};
 const title=()=>page.getByLabel("Title",{exact:true}),body=()=>page.getByLabel("Note text",{exact:false});
 const section=name=>page.getByLabel(name,{exact:false});
 const reviewer=()=>page.locator("label",{hasText:/^(Reviewer|Réviseur)/}).locator("select");
 const changePatient=()=>page.getByRole("button",{name:/^(Change patient|Changer de patient)$/});
 const tryAgain=()=>page.getByRole("button",{name:/^(Try again|Réessayer)$/}).first();
 const statusText=()=>page.locator("[data-clinical-status]").innerText();
 const save=async name=>{await page.getByRole("button",{name,exact:true}).click();await ready();};

 // 1. The stored draft opens by itself (no separate load step).
 await open();assert.equal(await title().inputValue(),"Synthetic stored title");pass();
 // 2. Unsaved edits and a reviewer picked by name from the staff list; review cannot be asked while edits are unsaved.
 await title().fill("Synthetic unsaved title");await body().fill("Synthetic unsaved body");await section("History").fill("Synthetic unsaved history");await section("Assessment").fill("Synthetic unsaved assessment");await reviewer().selectOption(COLLEAGUE);
 assert.equal(await reviewer().locator(`option[value="${REVIEWER}"]`).count(),0,"the author is not offered as reviewer");
 assert.equal(await page.getByRole("button",{name:"Request review",exact:true}).isDisabled(),true);pass();
 // 3. Leaving through a shell link asks first; cancelling keeps the edits.
 await page.locator("#synthetic-shell-link").click();await answer(false);assert.equal(new URL(page.url()).pathname,"/");assert.equal(await title().inputValue(),"Synthetic unsaved title");pass();
 // 4. While a save is pending every editor control is locked and links are held without a question.
 fixture.commandHold=defer();await page.getByRole("button",{name:"Save title",exact:true}).click();await phase("saving");
 for(const input of [title(),body(),section("History"),changePatient(),reviewer()])assert.equal(await input.isDisabled(),true);
 const dialogsBeforePending=dialogs;await page.locator("#synthetic-shell-link").click();await noDialog();assert.equal(new URL(page.url()).pathname,"/");assert.equal(dialogs,dialogsBeforePending);pass();
 // 5. The saved part is stored; the other unsaved parts survive the readback.
 fixture.commandHold.resolve();fixture.commandHold=null;await ready();
 assert.equal(await body().inputValue(),"Synthetic unsaved body");assert.equal(await section("History").inputValue(),"Synthetic unsaved history");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");assert.equal(fixture.notes.get(N).title,"Synthetic unsaved title");pass();
 await page.locator(".syn-note-section").filter({has:section("History")}).getByRole("button",{name:"Save section",exact:true}).click();await ready();
 assert.equal(await body().inputValue(),"Synthetic unsaved body");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");pass();
 await save("Save text");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");
 await page.locator(".syn-note-section").filter({has:section("Assessment")}).getByRole("button",{name:"Save section",exact:true}).click();await ready();
 assert.equal(await page.getByRole("button",{name:"Request review",exact:true}).isDisabled(),false);pass();
 // 6. Save and reload restores the draft from the server (the chosen reviewer makes the page ask the native unload question once).
 await page.reload();await ready();assert.equal(await body().inputValue(),"Synthetic unsaved body");assert.equal(await title().inputValue(),"Synthetic unsaved title");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");assert.equal(await section("History").inputValue(),"Synthetic unsaved history");pass();
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes("Synthetic unsaved")||storage.includes(P)||storage.includes(E)||storage.includes(N),false);pass();
 // 7. Reviewer assignment: the review request carries the colleague chosen by name, and the reviewer is cleared afterwards.
 await reviewer().selectOption(COLLEAGUE);await save("Request review");
 assert.equal(fixture.commands.at(-1).operation,"note.request_review");assert.equal(fixture.commands.at(-1).inputs.reviewerId,COLLEAGUE);assert.equal(fixture.notes.get(N).status,"REVIEW");pass();
 fixture.notes.get(N).status="DRAFT";
 // 7b. When the staff list cannot be read, the reviewer is typed as a staff reference instead.
 fixture.staffStatus=503;await open();const typed=page.getByLabel("Reviewer's staff reference",{exact:true});await typed.fill(COLLEAGUE.toUpperCase());assert.equal(await typed.inputValue(),COLLEAGUE);assert.equal(await page.getByRole("button",{name:"Request review",exact:true}).isDisabled(),false);fixture.staffStatus=0;pass();
 // 8. A failed save keeps the typed text.
 await open();await body().fill("Synthetic retained failed body");fixture.nextStatus=503;await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("unavailable");assert.equal(await body().inputValue(),"Synthetic retained failed body");pass();
 // 9. With unsaved text, reloading, changing patient, starting a note or choosing another note all ask first; cancelling changes nothing.
 const commandsBefore=fixture.commands.length;
 await tryAgain().click();await answer(false);
 await changePatient().click();await answer(false);
 await page.getByRole("button",{name:"Start a new note",exact:true}).click();await answer(false);
 await page.locator("#note-id").selectOption("");await answer(false);assert.equal(await page.locator("#note-id").inputValue(),N);
 assert.equal(await body().inputValue(),"Synthetic retained failed body");assert.equal(fixture.commands.length,commandsBefore);pass();
 notVerified("switching patient or visit with the patient and visit lists while text is unsaved","the editor now shows the patient banner with a Change patient button; the patient and visit lists only appear after the patient is cleared, so only Change patient and the note list are exercised");
 // 10. Clearing patient context after confirming drops the note and the unsaved-navigation guard.
 await changePatient().click();await answer(true);
 await page.locator("#note-patient").waitFor({state:"attached"});assert.equal(await body().count(),0);assert.equal(await page.locator("#note-patient").inputValue(),"");assert.equal(await page.evaluate(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),false,"clearing the patient clears the unsaved navigation state");pass();
 // 11. A read in flight cannot be overtaken by clearing the patient: the control is locked until the read settles.
 fixture.readHold=defer();await page.goto(origin+"/?screen=M05-S02");await phase("loading");assert.equal(await changePatient().isDisabled(),true);fixture.readHold.resolve();fixture.readHold=null;await ready();await selectLanguage("en");pass();
 notVerified("clearing patient context while a note read is in flight discards the late reply","the screen now disables Change patient while a read is loading, so the race cannot be started from the page; the disabled control is asserted instead");
 // 12. A reply with a revision that does not follow is never treated as saved; a conflict keeps the text.
 await open();await body().fill("Synthetic invalid acknowledgement");fixture.invalidRevision=true;await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("unavailable");assert.equal(await body().inputValue(),"Synthetic invalid acknowledgement");assert.equal((await statusText()).includes("Saved."),false);pass();
 fixture.nextStatus=409;await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("conflict");assert.equal(await body().inputValue(),"Synthetic invalid acknowledgement");pass();
 // 13. A retry after a lost reply reuses the same command and makes no duplicate.
 await open();await body().fill("Synthetic exactly-once text");fixture.failAfterCommit=true;await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("unavailable");
 const uncertainCommand=fixture.commands.at(-1),committedRevision=fixture.revision;
 await save("Save text");assert.equal(fixture.commands.at(-1).commandId,uncertainCommand.commandId);assert.equal(fixture.commands.at(-1).expectedRevision,uncertainCommand.expectedRevision);assert.equal(fixture.revision,committedRevision);assert.equal(await body().inputValue(),"Synthetic exactly-once text");pass();
 // 14. An accepted save whose readback fails locks further saves until the note is opened again.
 await body().fill("Synthetic acknowledged text");fixture.noteReadStatus=503;await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("unavailable");
 const acknowledgedCount=fixture.commands.length;assert.equal(await page.getByRole("button",{name:"Save text",exact:true}).isDisabled(),true);assert.equal((await statusText()).includes("Open the note again before the next step."),true);assert.equal(fixture.commands.length,acknowledgedCount);
 await tryAgain().click();await answer(true);await ready();assert.equal(await body().inputValue(),"Synthetic acknowledged text");pass();
 for(const badRevision of [fixture.revision,fixture.revision-1,Number.MAX_SAFE_INTEGER+1]){
  await open();await body().fill("Synthetic nonmonotonic acknowledgement");fixture.invalidRevision={value:badRevision};await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("unavailable");assert.equal(await body().inputValue(),"Synthetic nonmonotonic acknowledgement");assert.equal((await statusText()).includes("Saved."),false);pass();
 }
 // 15. Starting a note after a lost reply reuses the same note identifier.
 await open();const notesBeforeCreate=fixture.notes.size;fixture.failAfterCommit=true;await page.getByRole("button",{name:"Start a new note",exact:true}).click();await phase("unavailable");const uncertainCreate=fixture.commands.at(-1),createRevision=fixture.revision;await page.getByRole("button",{name:"Start a new note",exact:true}).click();await ready();assert.equal(fixture.commands.at(-1).commandId,uncertainCreate.commandId);assert.equal(fixture.commands.at(-1).inputs.noteId,uncertainCreate.inputs.noteId);assert.equal(fixture.notes.size,notesBeforeCreate+1);assert.equal(fixture.revision,createRevision);pass();
 // 16. A refused read shows nothing of the note.
 fixture.summaryReadStatus=0;fixture.noteReadStatus=403;await page.goto(origin+"/?screen=M05-S02");await phase("denied");assert.equal(await body().count(),0);pass();
 // 17. A write between the two revision reads is a conflict; opening again shows the server text.
 fixture.concurrentReadWrite=true;await page.goto(origin+"/?screen=M05-S02");await phase("conflict");assert.equal(await body().count(),0);await tryAgain().click();await ready();assert.equal(await body().inputValue(),"Synthetic concurrent server text");pass();
 await selectLanguage("en");await body().fill("Synthetic local pending text");fixture.concurrentReadWrite=true;await page.getByRole("button",{name:"Save title",exact:true}).click();await phase("conflict");assert.equal(await body().inputValue(),"Synthetic local pending text");assert.equal(await page.getByRole("button",{name:"Save text",exact:true}).isDisabled(),true);pass();
 // 18. A sign-in that ended keeps the text for the same person, unsaved; another person who takes the screen finds none of it.
 const unloadGuarded=()=>page.evaluate(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;});
 await open();await body().fill("SYNTHETIC PRIVATE BUFFER 401");fixture.nextStatus=401;await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("login");
 assert.equal(await body().inputValue(),"SYNTHETIC PRIVATE BUFFER 401");assert.equal(await page.getByText("Saved.",{exact:false}).count(),0);assert.equal(await unloadGuarded(),true,"the unsaved text is still guarded");
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent("medicuria:session-reset",{detail:{samePerson:false}})));
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll("input,textarea")).some(field=>field.value.includes("SYNTHETIC PRIVATE BUFFER")));
 assert.equal((await page.locator("#root").innerText()).includes("SYNTHETIC PRIVATE BUFFER"),false);assert.equal(await unloadGuarded(),false);pass();
 // A refusal or a missing record wipes the private buffer and the patient context.
 for(const status of [403,404]){
  await open();await body().fill("SYNTHETIC PRIVATE BUFFER "+status);fixture.nextStatus=status;await page.getByRole("button",{name:"Save text",exact:true}).click();await phase("denied");assert.equal(await body().count(),0);assert.equal((await page.locator("#root").innerText()).includes("SYNTHETIC PRIVATE BUFFER"),false);await page.locator("#note-patient").waitFor({state:"attached"});assert.equal(await page.locator("#note-patient").inputValue(),"");assert.equal(await page.evaluate(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),false,"scope denial clears the unsaved navigation state");pass();
 }
 // 19. French: labels and saving work, and the language persists into the amendment screen.
 await open();await selectLanguage("fr");await page.getByLabel("Titre",{exact:true}).fill("Titre synthétique");await page.getByLabel("Texte de la note",{exact:false}).fill("Texte synthétique non envoyé");await save("Enregistrer le titre");assert.equal(await page.getByLabel("Texte de la note",{exact:false}).inputValue(),"Texte synthétique non envoyé");assert.equal(fixture.notes.get(N).title,"Titre synthétique");pass();
 fixture.notes.get(N).status="SIGNED";await navigate("M05-S05");
 assert.equal(await page.locator("section.syn-note").getAttribute("lang"),"fr","French persists across editor-to-amendment navigation");
 assert.equal(await page.getByRole("button",{name:"English",exact:true}).isVisible(),true);assert.equal(await page.evaluate(()=>localStorage.getItem("synq_lang")),"fr");pass();
 // 20. Amendment linking: the amendment is a new note linked to the signed parent, and a retry makes no duplicate.
 await selectLanguage("en");const notesBeforeAmend=fixture.notes.size;fixture.failAfterCommit=true;await page.getByRole("button",{name:"Add an amendment",exact:true}).click();await phase("unavailable");const uncertainAmend=fixture.commands.at(-1),amendRevision=fixture.revision;
 assert.equal(uncertainAmend.operation,"note.start_amendment");assert.equal(uncertainAmend.inputs.parentId,N,"the amendment names the signed note it amends");
 await page.getByRole("button",{name:"Add an amendment",exact:true}).click();await ready();assert.equal(fixture.commands.at(-1).commandId,uncertainAmend.commandId);assert.equal(fixture.commands.at(-1).inputs.noteId,uncertainAmend.inputs.noteId);assert.equal(fixture.notes.size,notesBeforeAmend+1);assert.equal(fixture.notes.get(uncertainAmend.inputs.noteId).parent,N);assert.equal(fixture.revision,amendRevision);pass();
 const amendment=page.getByLabel("Amendment text",{exact:false});await amendment.fill("Synthetic pending amendment");assert.equal(await page.getByRole("button",{name:"Sign amendment",exact:true}).isDisabled(),true);
 await changePatient().click();await answer(false);assert.equal(await amendment.inputValue(),"Synthetic pending amendment");await save("Save amendment");assert.equal(await amendment.inputValue(),"Synthetic pending amendment");assert.equal(await page.getByRole("button",{name:"Sign amendment",exact:true}).isDisabled(),false);pass();

 // 21. Real anchor activation: shared-shell SPA pattern, native navigation and own task links.
 const installNavigationLinks=async()=>page.evaluate(()=>{
  document.querySelector("#navigation-fixture")?.remove();const holder=document.createElement("nav");holder.id="navigation-fixture";
  for(const [id,href,target] of [["spa","/synthetic-spa-target",""],["native","/synthetic-native-target",""],["blank","/synthetic-new-tab","_blank"],["hash","#synthetic-anchor",""]]){
   const anchor=document.createElement("a");anchor.id="navigation-"+id;anchor.href=href;anchor.target=target;anchor.textContent="Synthetic "+id;
   if(id==="spa"||id==="blank")anchor.addEventListener("click",event=>{if(event.defaultPrevented)return;event.preventDefault();window.__fixtureAllowedActivation=true;if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||target==="_blank")return;window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:href}));history.pushState({},"",href);});
   holder.append(anchor);
  }document.body.prepend(holder);
 });
 for(const language of ["en","fr"]){
  const titleLabel=language==="fr"?"Titre":"Title";
  fixture.notes.get(N).status="DRAFT";await navigate();await selectLanguage(language);await page.getByLabel(titleLabel,{exact:true}).fill("SYNTHETIC UNSAVED NAVIGATION");await installNavigationLinks();
  for(const keyboard of [false,true]){
   const before=dialogs;if(keyboard){await page.locator("#navigation-spa").focus();await page.keyboard.press("Enter");}else await page.locator("#navigation-spa").click();
   await answer(false);assert.equal(dialogs-before,1);assert.match(navigationMessages.at(-1),language==="fr"?/Des modifications/:/You have unsaved/);assert.equal(new URL(page.url()).pathname,"/");assert.equal(await page.getByLabel(titleLabel,{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");pass();
  }
  const ownBefore=dialogs;await page.locator("[data-m05-task-links] a").first().click();await answer(false);assert.equal(dialogs-ownBefore,1);assert.equal(await page.getByLabel(titleLabel,{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");pass();
  const safeBefore=dialogs;await page.locator("#navigation-blank").click();await page.locator("#navigation-spa").dispatchEvent("click",{button:0,ctrlKey:true});await page.locator("#navigation-hash").click();await noDialog();assert.equal(dialogs,safeBefore);assert.equal(await page.getByLabel(titleLabel,{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");await page.evaluate(()=>history.replaceState({},"","/"+location.search));pass();
  nativeMode="dismiss";const reloadBefore=nativeDialogs;await page.reload({timeout:3000}).catch(()=>{});assert.equal(nativeDialogs-reloadBefore,1,"cancelled refresh uses one native unload warning");assert.equal(await page.getByLabel(titleLabel,{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");pass();
  nativeMode="accept";const nativeBefore=nativeDialogs;await page.locator("#navigation-native").click();await answer(true);await page.waitForURL(url=>new URL(url).pathname==="/synthetic-native-target");assert.equal(nativeDialogs-nativeBefore,0,"one in-page question, no second native unload prompt");pass();
 }
 // 22. While a save is pending, links are held silently, task links are hidden and unload is guarded.
 fixture.notes.get(N).status="DRAFT";await open();await title().fill("SYNTHETIC UNSAVED NAVIGATION");await installNavigationLinks();fixture.commandHold=defer();await page.getByRole("button",{name:"Save title",exact:true}).click();await phase("saving");
 const pendingDialogs=dialogs;await page.locator("#navigation-spa").focus();await page.keyboard.press("Enter");await noDialog();assert.equal(await page.locator("[data-m05-task-links] a").count(),0,"note next-task links are hidden while a command is pending");assert.equal(new URL(page.url()).pathname,"/");assert.equal(dialogs,pendingDialogs);assert.equal(await page.evaluate(()=>{const event=new Event("beforeunload",{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;}),true);pass();
 fixture.commandHold.resolve();fixture.commandHold=null;await ready();
 assert.deepEqual(clientErrors,[],"React client errors");
 console.log(JSON.stringify({scope:"synthetic_api_fixture_real_react_chrome",assertions,dialogs,nativeDialogs,notVerified:NOT_VERIFIED,reactVersion:JSON.parse(await readFile(path.join(reactRoot,"package.json"),"utf8")).version,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveHospitalIntegration:false}));
 await context.close();
}finally{
 await browser?.close();
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 await rm(temporary,{recursive:true,force:true});
}
