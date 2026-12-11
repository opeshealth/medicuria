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
const P="11111111-1111-4111-8111-111111111111",P2="22222222-2222-4222-8222-222222222222",E="33333333-3333-4333-8333-333333333333",N="44444444-4444-4444-8444-444444444444",REVIEWER="55555555-5555-4555-8555-555555555555";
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
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import NoteWorkbench from ${JSON.stringify(source)};import {handOff} from ${JSON.stringify(path.join(root,"apps/web/lib/clinical-notes-and-diagnoses/task-context.ts"))};if(!handOff(${JSON.stringify({patient:"11111111-1111-4111-8111-111111111111",encounter:"33333333-3333-4333-8333-333333333333",note:"44444444-4444-4444-8444-444444444444"})}))throw Error("Synthetic note context not available");const originalFetch=window.fetch.bind(window);window.fetch=(url,options)=>originalFetch(url,window.__ignoreAbort&&options?{...options,signal:undefined}:options);const screen=new URLSearchParams(location.search).get("screen")==="M05-S05"?"M05-S05":"M05-S02";createRoot(document.getElementById("root")).render(<NoteWorkbench screen={screen}/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,"http://localhost");
   if(url.pathname==="/"){res.setHeader("content-type","text/html");res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M05 regression fixture</title><link rel="stylesheet" href="/styles.css"></head><body><a id="synthetic-shell-link" href="/shell-target">Synthetic shell navigation</a><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
   if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
   if(url.pathname==="/styles.css"){res.setHeader("content-type","text/css");res.end(await readFile(path.join(root,"apps/web/components/notes/note-workbench.css")));return;}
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
 const transport=`http://127.0.0.1:${server.address().port}`,origin="https://note-persistence.fixture";
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext();
 // Keep the real secure-cookie contract; only the synthetic HTTP transport is intercepted.
 await context.route(origin+"/**",async route=>{const url=new URL(route.request().url());const response=await route.fetch({url:transport+url.pathname+url.search});await route.fulfill({response});});
 await context.addCookies([{name:"__Host-synq_ops_csrf",value:"synthetic-session-a",url:origin,secure:true,sameSite:"Strict"}]);
 const page=await context.newPage();const clientErrors=[];page.on("pageerror",error=>clientErrors.push(error.name+": "+error.message));let dialogMode="accept",dialogs=0;const navigationMessages=[];
 page.on("dialog",async dialog=>{dialogs++;navigationMessages.push(dialog.message());await(dialogMode==="dismiss"?dialog.dismiss():dialog.accept());});
 const ready=()=>page.locator('[data-clinical-status="ready"]').waitFor();
 // Independent English scenarios choose the real visible control; saved locale is never reset in storage.
 const selectLanguage=async language=>{
  const editor=page.locator("main.syn-note");await editor.waitFor();
  if(await editor.getAttribute("lang")!==language)await editor.getByRole("button",{name:language==="en"?"English":"Français",exact:true}).click();
  await page.locator(`main.syn-note[lang="${language}"]`).waitFor();
 };
 const navigate=async(screen="M05-S02")=>{await page.goto(origin+"/?screen="+screen);await ready();};
 const open=async(screen="M05-S02")=>{await navigate(screen);await selectLanguage("en");};
 const title=()=>page.getByLabel("Title",{exact:true}),body=()=>page.getByLabel("Note text",{exact:false});
 const section=name=>page.getByLabel(name,{exact:false});
 const save=async name=>{await page.getByRole("button",{name,exact:true}).click();await ready();};
 await open();assert.equal(await title().inputValue(),"Synthetic stored title");pass();
 await title().fill("Synthetic unsaved title");await body().fill("Synthetic unsaved body");await section("History").fill("Synthetic unsaved history");await section("Assessment").fill("Synthetic unsaved assessment");await page.getByLabel("Reviewer staff identifier",{exact:true}).fill(REVIEWER);
 assert.equal(await page.getByRole("button",{name:"Request review",exact:true}).isDisabled(),true);pass();
 dialogMode="dismiss";await page.locator("#synthetic-shell-link").click();assert.equal(new URL(page.url()).pathname,"/");assert.equal(await title().inputValue(),"Synthetic unsaved title");pass();dialogMode="accept";
 fixture.commandHold=defer();await page.getByRole("button",{name:"Save title",exact:true}).click();await page.locator('[data-clinical-status="saving"]').waitFor();
 for(const input of [title(),body(),section("History"),page.locator("#note-patient"),page.getByLabel("Reviewer staff identifier",{exact:true})])assert.equal(await input.isDisabled(),true);
 const dialogsBeforePending=dialogs;await page.locator("#synthetic-shell-link").click();assert.equal(new URL(page.url()).pathname,"/");assert.equal(dialogs,dialogsBeforePending);pass();
 fixture.commandHold.resolve();fixture.commandHold=null;await ready();
 assert.equal(await body().inputValue(),"Synthetic unsaved body");assert.equal(await section("History").inputValue(),"Synthetic unsaved history");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");assert.equal(fixture.notes.get(N).title,"Synthetic unsaved title");pass();
 await page.locator(".syn-note-section").filter({has:section("History")}).getByRole("button",{name:"Save section",exact:true}).click();await ready();
 assert.equal(await body().inputValue(),"Synthetic unsaved body");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");pass();
 await save("Save text");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");
 await page.locator(".syn-note-section").filter({has:section("Assessment")}).getByRole("button",{name:"Save section",exact:true}).click();await ready();
 assert.equal(await page.getByRole("button",{name:"Request review",exact:true}).isDisabled(),false);pass();
 await page.reload();await ready();assert.equal(await body().inputValue(),"Synthetic unsaved body");assert.equal(await title().inputValue(),"Synthetic unsaved title");assert.equal(await section("Assessment").inputValue(),"Synthetic unsaved assessment");pass();
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes("Synthetic unsaved")||storage.includes(P)||storage.includes(E)||storage.includes(N),false);pass();
 await body().fill("Synthetic retained failed body");fixture.nextStatus=503;await page.getByRole("button",{name:"Save text",exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();assert.equal(await body().inputValue(),"Synthetic retained failed body");pass();
 dialogMode="dismiss";const commandsBefore=fixture.commands.length;
 await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await page.getByRole("button",{name:"Clear patient context",exact:true}).click();await page.getByRole("button",{name:"Start new draft",exact:true}).click();
 await page.locator("#note-patient").selectOption(P2);await page.locator("#note-encounter").selectOption("");await page.locator("#note-id").selectOption("");assert.equal(await page.locator("#note-encounter").inputValue(),E);assert.equal(await page.locator("#note-id").inputValue(),N);
 assert.equal(await body().inputValue(),"Synthetic retained failed body");assert.equal(await page.locator("#note-patient").inputValue(),P);assert.equal(fixture.commands.length,commandsBefore);pass();
 dialogMode="accept";await page.getByRole("button",{name:"Clear patient context",exact:true}).click();assert.equal(await body().count(),0);assert.equal(await page.locator("#note-patient").inputValue(),"");assert.equal(await page.evaluate(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),false,"scope denial clears the unsaved navigation state");pass();
 await open();await page.evaluate(()=>{window.__ignoreAbort=true;});fixture.readHold=defer();await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await page.locator('[data-clinical-status="loading"]').waitFor();await page.getByRole("button",{name:"Clear patient context",exact:true}).click();fixture.readHold.resolve();fixture.readHold=null;await page.waitForTimeout(100);assert.equal(await body().count(),0);assert.equal(await page.locator('[data-clinical-status="idle"]').count(),1);pass();
 await open();await body().fill("Synthetic invalid acknowledgement");fixture.invalidRevision=true;await page.getByRole("button",{name:"Save text",exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();assert.equal(await body().inputValue(),"Synthetic invalid acknowledgement");assert.equal((await page.locator('[data-clinical-status]').innerText()).includes("Command accepted"),false);pass();
 fixture.nextStatus=409;await page.getByRole("button",{name:"Save text",exact:true}).click();await page.locator('[data-clinical-status="conflict"]').waitFor();assert.equal(await body().inputValue(),"Synthetic invalid acknowledgement");pass();
 await open();await body().fill("Synthetic exactly-once text");fixture.failAfterCommit=true;await page.getByRole("button",{name:"Save text",exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();
 const uncertainCommand=fixture.commands.at(-1),committedRevision=fixture.revision;
 await save("Save text");assert.equal(fixture.commands.at(-1).commandId,uncertainCommand.commandId);assert.equal(fixture.commands.at(-1).expectedRevision,uncertainCommand.expectedRevision);assert.equal(fixture.revision,committedRevision);assert.equal(await body().inputValue(),"Synthetic exactly-once text");pass();
 await body().fill("Synthetic acknowledged text");fixture.noteReadStatus=503;await page.getByRole("button",{name:"Save text",exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();
 const acknowledgedCount=fixture.commands.length;assert.equal(await page.getByRole("button",{name:"Save text",exact:true}).isDisabled(),true);assert.equal((await page.locator('[data-clinical-status]').innerText()).includes("Reload its authorized readback"),true);assert.equal(fixture.commands.length,acknowledgedCount);await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await ready();assert.equal(await body().inputValue(),"Synthetic acknowledged text");pass();
 for(const badRevision of [fixture.revision,fixture.revision-1,Number.MAX_SAFE_INTEGER+1]){
  await open();await body().fill("Synthetic nonmonotonic acknowledgement");fixture.invalidRevision={value:badRevision};await page.getByRole("button",{name:"Save text",exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();assert.equal(await body().inputValue(),"Synthetic nonmonotonic acknowledgement");assert.equal((await page.locator('[data-clinical-status]').innerText()).includes("Command accepted"),false);pass();
 }
 await open();const notesBeforeCreate=fixture.notes.size;fixture.failAfterCommit=true;await page.getByRole("button",{name:"Start new draft",exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();const uncertainCreate=fixture.commands.at(-1),createRevision=fixture.revision;await page.getByRole("button",{name:"Start new draft",exact:true}).click();await ready();assert.equal(fixture.commands.at(-1).commandId,uncertainCreate.commandId);assert.equal(fixture.commands.at(-1).inputs.noteId,uncertainCreate.inputs.noteId);assert.equal(fixture.notes.size,notesBeforeCreate+1);assert.equal(fixture.revision,createRevision);pass();
 await open();fixture.summaryReadStatus=0;fixture.noteReadStatus=403;await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await page.locator('[data-clinical-status="denied"]').waitFor();assert.equal(await body().count(),0);pass();
 fixture.concurrentReadWrite=true;await page.goto(origin+"/?screen=M05-S02");await page.locator('[data-clinical-status="conflict"]').waitFor();assert.equal(await body().count(),0);await page.getByRole("button",{name:"Load authorized record",exact:true}).click();await ready();assert.equal(await body().inputValue(),"Synthetic concurrent server text");pass();
 await body().fill("Synthetic local pending text");fixture.concurrentReadWrite=true;await page.getByRole("button",{name:"Save title",exact:true}).click();await page.locator('[data-clinical-status="conflict"]').waitFor();assert.equal(await body().inputValue(),"Synthetic local pending text");assert.equal(await page.getByRole("button",{name:"Save text",exact:true}).isDisabled(),true);pass();
 for(const status of [401,403,404]){
  await open();await body().fill("SYNTHETIC PRIVATE BUFFER "+status);fixture.nextStatus=status;await page.getByRole("button",{name:"Save text",exact:true}).click();await page.locator(`[data-clinical-status="${status===401?"login":"denied"}"]`).waitFor();assert.equal(await body().count(),0);assert.equal((await page.locator("main").innerText()).includes("SYNTHETIC PRIVATE BUFFER"),false);assert.equal(await page.locator("#note-patient").inputValue(),"");assert.equal(await page.evaluate(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),false,"scope denial clears the unsaved navigation state");pass();
 }
 await open();await selectLanguage("fr");await page.getByLabel("Titre",{exact:true}).fill("Titre synthétique");await page.getByLabel("Texte de la note",{exact:false}).fill("Texte synthétique non envoyé");await save("Enregistrer le titre");assert.equal(await page.getByLabel("Texte de la note",{exact:false}).inputValue(),"Texte synthétique non envoyé");pass();
 fixture.notes.get(N).status="SIGNED";await navigate("M05-S05");
 assert.equal(await page.locator("main.syn-note").getAttribute("lang"),"fr","French persists across editor-to-amendment navigation");
 assert.equal(await page.getByRole("button",{name:"English",exact:true}).isVisible(),true);assert.equal(await page.evaluate(()=>localStorage.getItem("synq_lang")),"fr");pass();
 await selectLanguage("en");const notesBeforeAmend=fixture.notes.size;fixture.failAfterCommit=true;await page.getByRole("button",{name:"Create linked amendment",exact:true}).click();await page.locator('[data-clinical-status="unavailable"]').waitFor();const uncertainAmend=fixture.commands.at(-1),amendRevision=fixture.revision;await page.getByRole("button",{name:"Create linked amendment",exact:true}).click();await ready();assert.equal(fixture.commands.at(-1).commandId,uncertainAmend.commandId);assert.equal(fixture.commands.at(-1).inputs.noteId,uncertainAmend.inputs.noteId);assert.equal(fixture.notes.size,notesBeforeAmend+1);assert.equal(fixture.revision,amendRevision);pass();
 const amendment=page.getByLabel("Amendment text",{exact:false});await amendment.fill("Synthetic pending amendment");assert.equal(await page.getByRole("button",{name:"Sign amendment",exact:true}).isDisabled(),true);
 dialogMode="dismiss";await page.getByRole("button",{name:"Clear patient context",exact:true}).click();assert.equal(await amendment.inputValue(),"Synthetic pending amendment");dialogMode="accept";await save("Save amendment");assert.equal(await amendment.inputValue(),"Synthetic pending amendment");assert.equal(await page.getByRole("button",{name:"Sign amendment",exact:true}).isDisabled(),false);pass();

 // Real anchor activation: shared-shell SPA pattern, native navigation and own task links.
 const installNavigationLinks=async()=>page.evaluate(()=>{
  document.querySelector("#navigation-fixture")?.remove();const holder=document.createElement("nav");holder.id="navigation-fixture";
  for(const [id,href,target] of [["spa","/synthetic-spa-target",""],["native","/synthetic-native-target",""],["blank","/synthetic-new-tab","_blank"],["hash","#synthetic-anchor",""]]){
   const anchor=document.createElement("a");anchor.id="navigation-"+id;anchor.href=href;anchor.target=target;anchor.textContent="Synthetic "+id;
   if(id==="spa"||id==="blank")anchor.addEventListener("click",event=>{if(event.defaultPrevented)return;event.preventDefault();window.__fixtureAllowedActivation=true;if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||target==="_blank")return;window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:href}));history.pushState({},"",href);});
   holder.append(anchor);
  }document.body.prepend(holder);
 });
 for(const language of ["en","fr"]){
  fixture.notes.get(N).status="DRAFT";await navigate();await selectLanguage(language);await page.getByLabel(language==="fr"?"Titre":"Title",{exact:true}).fill("SYNTHETIC UNSAVED NAVIGATION"); await installNavigationLinks();dialogMode="dismiss";
  for(const keyboard of [false,true]){
   const before=dialogs;if(keyboard){await page.locator("#navigation-spa").focus();await page.keyboard.press("Enter");}else await page.locator("#navigation-spa").click();
   assert.equal(dialogs-before,1);assert.match(navigationMessages.at(-1),language==="fr"?/^Des modifications/:/^You have unsaved/);assert.equal(new URL(page.url()).pathname,"/");assert.equal(await page.getByLabel(language==="fr"?"Titre":"Title",{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");pass();
  }
  const ownBefore=dialogs;await page.locator("[data-m05-task-links] a").first().click();assert.equal(dialogs-ownBefore,1);assert.equal(await page.getByLabel(language==="fr"?"Titre":"Title",{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");pass();
  const safeBefore=dialogs;await page.locator("#navigation-blank").click();await page.locator("#navigation-spa").dispatchEvent("click",{button:0,ctrlKey:true});await page.locator("#navigation-hash").click();assert.equal(dialogs,safeBefore);assert.equal(await page.getByLabel(language==="fr"?"Titre":"Title",{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");await page.evaluate(()=>history.replaceState({},"","/"+location.search));pass();
  const reloadBefore=dialogs;await page.reload({timeout:3000}).catch(()=>{});assert.equal(dialogs-reloadBefore,1,"cancelled refresh uses one native unload warning");assert.equal(await page.getByLabel(language==="fr"?"Titre":"Title",{exact:true}).inputValue(),"SYNTHETIC UNSAVED NAVIGATION");pass();
  dialogMode="accept"; const nativeBefore=dialogs;await page.locator("#navigation-native").click();assert.equal(new URL(page.url()).pathname,"/synthetic-native-target");assert.equal(dialogs-nativeBefore,1,"one custom prompt, no second native unload prompt");pass();
 }
 fixture.notes.get(N).status="DRAFT";await open();await title().fill("SYNTHETIC UNSAVED NAVIGATION"); await installNavigationLinks();dialogMode="dismiss"; const language="en";fixture.commandHold=defer();await page.getByRole("button",{name:language==="fr"?"Enregistrer le titre":"Save title",exact:true}).click();await page.locator('[data-clinical-status="saving"]').waitFor();
 const pendingDialogs=dialogs;await page.locator("#navigation-spa").focus();await page.keyboard.press("Enter");assert.equal(await page.locator("[data-m05-task-links] a").count(),0,"note next-task links are hidden while a command is pending");assert.equal(new URL(page.url()).pathname,"/");assert.equal(dialogs,pendingDialogs);assert.equal(await page.evaluate(()=>{const event=new Event("beforeunload",{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;}),true);pass();
 fixture.commandHold.resolve();fixture.commandHold=null;await ready(); dialogMode="accept";
 assert.deepEqual(clientErrors,[],"React client errors");
 console.log(JSON.stringify({scope:"synthetic_api_fixture_real_react_chrome",assertions,dialogs,reactVersion:JSON.parse(await readFile(path.join(reactRoot,"package.json"),"utf8")).version,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveHospitalIntegration:false}));
 await context.close();
}finally{
 await browser?.close();
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 await rm(temporary,{recursive:true,force:true});
}
