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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m05-diagnosis-"));
const source=path.join(root,"apps/web/components/diagnoses/DiagnosisWorkbench.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");
const P="11111111-1111-4111-8111-111111111111",P2="22222222-2222-4222-8222-222222222222",E="33333333-3333-4333-8333-333333333333",E2="55555555-5555-4555-8555-555555555555",D="44444444-4444-4444-8444-444444444444";
/** The hospital patient numbers the registry gives with a patient; the pages show these, never a piece of the internal reference. */
const NUMBERS={[P]:"SPH-0000001",[P2]:"SPH-0000002"};
let server,browser,assertions=0,dialogs=0,status=0,invalid=false,hold=null,readHold=null;
const commands=[],ledger=new Map();let persisted=[];
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const reply=(res,code,value)=>{res.writeHead(code,{"content-type":"application/json"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {DiagnosisWorkbench} from ${JSON.stringify(source)};const originalFetch=window.fetch.bind(window);window.fetch=(url,options)=>originalFetch(url,window.__ignoreAbort&&options?{...options,signal:undefined}:options);const screen=new URLSearchParams(location.search).get("screen")==="M05-S05"?"M05-S05":"M05-S02";createRoot(document.getElementById("root")).render(<DiagnosisWorkbench/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));

 server=createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 // The history addresses serve the page too: leaving through Back or Forward after the question is a full page load.
 if(url.pathname==="/"||url.pathname.startsWith("/history/")){res.setHeader("content-type","text/html");res.end('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
 if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
 if(url.pathname==="/api/registry/proxy/page"){reply(res,200,{items:[P,P2].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:"VERIFIED"}))});return;}
 if(url.pathname.startsWith("/api/registry/proxy/read/")){const patientId=url.pathname.split("/").at(-1);reply(res,200,{patientId,patientNumber:NUMBERS[patientId],legalName:"SYNTHETIC",dateOfBirth:null});return;}
 if(url.pathname.startsWith("/api/beds/proxy/encounter-worklist-patient/")){const patientId=url.pathname.split("/").at(-1);reply(res,200,{items:[{patientId,encounterId:patientId===P2?E2:E,stage:"ACTIVE",revision:1}]});return;}
 if(url.pathname.startsWith("/api/diagnoses/proxy/lineage/")){const snapshot=structuredClone(persisted);if(readHold)await readHold.promise;reply(res,200,{diagnoses:url.pathname.endsWith(E)?snapshot:[]});return;}
 if(req.method==="POST"){
 let raw="";for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw),key=req.headers["idempotency-key"];commands.push({key,body,route:url.pathname});if(hold)await hold.promise;
 if(status){const value=status;status=0;reply(res,value,{error:"synthetic_refusal"});return;}
 if(invalid){invalid=false;reply(res,200,{});return;}
 if(!ledger.has(key)){ledger.set(key,body);persisted=[{diagnosisId:D,codeSystem:body.codeSystem,code:body.code,display:body.display,certainty:body.certainty,role:body.role,status:"ACTIVE"}];}
 reply(res,200,{diagnosisId:D,replay:false});return;
 }
 reply(res,404,{error:"synthetic_missing"});
 });server.listen(0,"127.0.0.1");await once(server,"listening");
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const base=`http://127.0.0.1:${server.address().port}`;
 const context=await browser.newContext();const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 // Native dialogs are now only the browser's own beforeunload prompt; every other question is the in-page <dialog> of the design kit.
 let nativeMode="accept",nativeDialogs=0;page.on("dialog",async d=>{nativeDialogs++;await(nativeMode==="dismiss"?d.dismiss():d.accept());});
 const navigationMessages=[];
 // The editor opens in front of the list (28 December 2026): a modal dialog of the design kit, marked data-in-front. A question about unsaved work
 // is a second, plain dialog above it.
 const editor=()=>page.locator("dialog[open][data-in-front]"),QUESTION="dialog[open]:not([data-in-front])";
 // In-page confirmation: the last button confirms, the one before it cancels.
 const answer=async accept=>{
  const open=page.locator(QUESTION);await open.waitFor();dialogs++;navigationMessages.push((await open.innerText()).trim());
  const buttons=open.locator("button");const n=await buttons.count();await buttons.nth(accept?n-1:n-2).click();await open.waitFor({state:"detached"}).catch(()=>{});
 };
 const noDialog=async()=>{await page.waitForTimeout(150);assert.equal(await page.locator(QUESTION).count(),0,"no confirmation is asked");};
 // While the editor is open the page behind it cannot be pressed at all. The guards of the page are still checked below, with a click sent to the
 // control directly, so that nothing depends on the dialog alone.
 const behind=async target=>{assert.equal(await editor().count(),1);await assert.rejects(target.click({trial:true,timeout:400}),"the page behind the open editor cannot be pressed");};
 const press=target=>target.dispatchEvent("click");
 const recordButton=()=>page.locator('[data-head-action="record-diagnosis"]');
 const guarded=()=>page.evaluate(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;});
 const code=()=>page.locator("#dg-code"),banner=()=>page.locator('[data-patient-context="dg"]');
 const changePatient=()=>page.getByRole("button",{name:/^(Change patient|Changer de patient)$/});
 // Use the editor's visible selector for each scenario; never erase shared preferences.
 const selectLanguage=async language=>{
  const selector=page.locator("#dg-lang");await selector.waitFor();
  if(await selector.inputValue()!==language)await selector.selectOption(language);
  await page.locator(`section[data-screen-id="M05-S03"][lang="${language}"]`).waitFor();
 };
 // The patient is chosen by the hospital number; a single visit is taken by itself and its diagnoses load without another press.
 const pick=async patient=>{await page.locator("#dg-patient option").filter({hasText:NUMBERS[patient]}).waitFor({state:"attached"});await page.locator("#dg-patient").selectOption(patient);};
 const choose=async(language="en",patient=P)=>{await selectLanguage(language);await pick(patient);await recordButton().waitFor();assert.equal(await code().count(),0,"no form stands on the page");await banner().getByText(NUMBERS[patient],{exact:false}).first().waitFor();};
 const open=async(language="en")=>{await page.goto(base);await choose(language);};
 // The form is reached from the filled button in the head of the list; every fill and every save happens inside the open dialog.
 const openEditor=async()=>{if(!await editor().count())await recordButton().click();await editor().locator("#dg-code").waitFor();};
 const enter=async()=>{await openEditor();await editor().locator("#dg-code").fill("SYN.1");await editor().locator("#dg-disp").fill("Synthetic diagnosis");};
 const save=()=>editor().getByRole("button",{name:"Record diagnosis",exact:true}).click();
 const notice=text=>page.getByRole("status").filter({hasText:text}).waitFor();

 // 1. Changing the patient with unsaved text asks first; cancelling keeps the patient and the draft.
 await open();assert.equal(await recordButton().getAttribute("class"),"button-primary");await enter();await behind(changePatient());await press(changePatient());await answer(false);
 assert.match(await banner().innerText(),new RegExp(NUMBERS[P]));assert.equal(await code().inputValue(),"SYN.1");assertions++;
 // 1b. Closing the editor with unsaved text asks first, inside the dialog; staying keeps the draft, and the question is asked again the next time.
 for(const close of [()=>page.keyboard.press("Escape"),()=>editor().getByRole("button",{name:"Close",exact:true}).click()]){
  await close();await editor().getByRole("button",{name:"Keep editing",exact:true}).click();await noDialog();
  assert.equal(await editor().count(),1);assert.equal(await code().inputValue(),"SYN.1");assert.equal(await page.locator("#dg-disp").inputValue(),"Synthetic diagnosis");assert.equal(await guarded(),true);assertions++;
 }
 // 2. A failed save keeps the draft.
 status=503;await save();await notice("synthetic_refusal");assert.equal(await code().inputValue(),"SYN.1");assertions++;
 // 3. The retry is the same command, is stored once, and locks the form and the patient while it runs.
 hold=defer();await save();await page.waitForFunction(()=>document.querySelector("#dg-code").matches(":disabled"));assert.equal(await changePatient().isDisabled(),true);hold.resolve();hold=null;
 await page.getByText("Saved.",{exact:true}).waitFor();assert.equal(commands.length,2);assert.deepEqual(commands[0],commands[1]);assert.equal(ledger.size,1);
 assert.equal(commands[1].route,"/api/diagnoses/proxy/record/"+E);assert.equal(commands[1].body.patientId,P);await editor().waitFor({state:"detached"});assert.equal(await code().count(),0,"the editor closes once the diagnosis is saved");assert.equal(await guarded(),false);assertions++;
 // 4. A selected diagnosis never follows to another patient.
 const correctRow=()=>page.getByRole("button",{name:"Correct SYN.1",exact:true});
 await correctRow().click();await page.waitForFunction(()=>document.querySelector("dialog[open] #dg-code")?.value==="SYN.1");
 assert.match(await editor().innerText(),/Correct the diagnosis: SYN\.1 · Synthetic diagnosis/,"the dialog names the row");
 // A correction opened and left untouched closes without a question; one that was changed asks, and leaving it drops the change.
 assert.equal(await guarded(),false);await page.keyboard.press("Escape");await editor().waitFor({state:"detached"});
 await correctRow().click();await editor().locator("#dg-disp").fill("Changed words");assert.equal(await guarded(),true);
 await page.keyboard.press("Escape");await editor().getByRole("button",{name:"Discard changes",exact:true}).click();await editor().waitFor({state:"detached"});assert.equal(await guarded(),false);
 await correctRow().click();await page.waitForFunction(()=>document.querySelector("dialog[open] #dg-disp")?.value==="Synthetic diagnosis");await editor().locator("#dg-disp").fill("Changed words");
 await behind(changePatient());await press(changePatient());await answer(true);await editor().waitFor({state:"detached"});await choose("en",P2);
 await page.getByText("No diagnosis recorded for this visit yet.",{exact:true}).waitFor();
 assert.equal(await code().count(),0);assert.equal(await page.locator("[data-row-action]").count(),0);assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);
 await openEditor();assert.equal(await code().inputValue(),"");assert.equal(await page.locator("#dg-disp").inputValue(),"");assert.match(await editor().innerText(),/Record a diagnosis/);await page.keyboard.press("Escape");await editor().waitFor({state:"detached"});assertions++;
 // 5. An answer that is not an acknowledgement is not a save.
 await open();await enter();invalid=true;await save();await notice("We do not know yet whether it was saved. Press again: it will not be recorded twice.");assert.equal(await page.getByText("Saved.",{exact:true}).count(),0);assert.equal(await code().inputValue(),"SYN.1");assertions++;
 // 6. A sign-in that ended keeps what was typed for the same person, unsaved; another person who takes the screen finds none of it.
 await open();await enter();status=401;await save();await page.getByText(/Your sign-in has ended/).first().waitFor();
 assert.equal(await code().inputValue(),"SYN.1");assert.equal(await page.getByText("Saved.",{exact:true}).count(),0);assert.equal(await guarded(),true,"the unsaved text is still guarded");
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent("medicuria:session-reset",{detail:{samePerson:false}})));
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll("input,textarea")).some(field=>/SYN\.1|Synthetic diagnosis/.test(field.value)));
 assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);assert.equal(await guarded(),false);assertions++;
 // A refusal or a missing record removes the form, the list and the unsaved-work guard.
 for(const denied of [403,404]){
  await open();await enter();assert.equal(await guarded(),true);status=denied;await save();await notice("synthetic_refusal");
  await code().waitFor({state:"detached"});assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);assert.equal(await guarded(),false,"scope denial clears the unsaved navigation state");assertions++;
 }
 // 7. A late read of the first patient is never shown after the patient changed.
 readHold=defer();await page.goto(base);await selectLanguage("en");const lateRead=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/diagnoses/proxy/lineage/"+E);
 await pick(P);await page.getByText("Loading the diagnoses.",{exact:false}).first().waitFor();await changePatient().click();await page.locator("#dg-patient").waitFor();
 readHold.resolve();readHold=null;await lateRead;await page.waitForTimeout(150);
 assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);assert.equal(await code().count(),0,"no diagnosis form without a patient and a visit");assert.equal(await recordButton().count(),0,"and no button that opens one");
 await choose("en",P2);assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);assertions++;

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
  await open(language);await enter();await installNavigationLinks();
  // The links of the page are behind the open editor and cannot be pressed or focused. The guard itself is still proven twice with a click sent to the link.
  await behind(page.locator("#navigation-spa"));await page.locator("#navigation-spa").focus();assert.equal(await page.evaluate(()=>document.activeElement?.id==="navigation-spa"),false,"a link behind the editor takes no focus");
  for(const round of [1,2]){
   const before=dialogs;await press(page.locator("#navigation-spa"));
   await answer(false);assert.equal(dialogs-before,1);assert.match(navigationMessages.at(-1),language==="fr"?/Des modifications/:/You have unsaved/);assert.equal(new URL(page.url()).pathname,"/");assert.equal(await code().inputValue(),"SYN.1");assertions++;
  }
  await behind(page.locator("[data-m05-task-links] a").first());await press(page.locator("[data-m05-task-links] a").first());await answer(false);await noDialog();assert.equal(new URL(page.url()).pathname,"/");assert.equal(await code().inputValue(),"SYN.1");assertions++;
  await press(page.locator("#navigation-blank"));await page.locator("#navigation-spa").dispatchEvent("click",{button:0,ctrlKey:true});await press(page.locator("#navigation-hash"));await noDialog();assert.equal(await code().inputValue(),"SYN.1");await page.evaluate(()=>history.replaceState({},"","/"+location.search));assertions++;
  nativeMode="dismiss";const reloadBefore=nativeDialogs;await page.reload({timeout:3000}).catch(()=>{});assert.equal(nativeDialogs-reloadBefore,1,"cancelled refresh uses one native unload warning");assert.equal(await code().inputValue(),"SYN.1");assertions++;
  nativeMode="accept";const nativeBefore=nativeDialogs;await press(page.locator("#navigation-native"));await answer(true);await page.waitForURL(url=>new URL(url).pathname==="/synthetic-native-target");assert.equal(nativeDialogs-nativeBefore,0,"one in-page question, no second native unload prompt");assertions++;
 }
 // The previous French case left through a real native link; a new editor keeps that preference.
 await page.goto(base);await page.locator('section[data-screen-id="M05-S03"][lang="fr"]').waitFor();
 assert.equal(await page.locator("#dg-lang").inputValue(),"fr","French persists across native navigation back to the editor");assert.equal(await page.evaluate(()=>localStorage.getItem("synq_lang")),"fr");assertions++;
 // While a save is pending every link is held without a question, and unload is guarded.
 await open();await enter();await installNavigationLinks();hold=defer();await save();await page.waitForFunction(()=>document.querySelector("#dg-code").matches(":disabled"));
 await press(page.locator("#navigation-spa"));await press(page.locator("[data-m05-task-links] a").first());await noDialog();assert.equal(new URL(page.url()).pathname,"/");assert.equal(await guarded(),true);assertions++;
 hold.resolve();hold=null;await page.getByText("Saved.",{exact:true}).waitFor();

 // Real browser Back and Forward between same-document addresses.
 const placeHistory=()=>page.evaluate(()=>{history.replaceState({},"","/history/list");history.pushState({},"","/history/editor");});
 const at=()=>new URL(page.url()).pathname;
 const traverse=async(direction,expectedBlocked)=>{
  await page.evaluate(()=>{
   window.__historySeen=null;
   window.navigation.addEventListener("navigate",event=>{queueMicrotask(()=>{window.__historySeen={kind:event.navigationType,blocked:event.defaultPrevented};});},{once:true});
  });
  // A cancelled browser traversal has no committed navigation to wait for.
  const operation=page[direction==="back"?"goBack":"goForward"]({timeout:1500}).catch(error=>{if(!expectedBlocked)throw error;});
  await page.waitForFunction(()=>window.__historySeen?.kind==="traverse",null,{timeout:5000});await operation;
  assert.equal(await page.evaluate(()=>window.__historySeen.blocked),expectedBlocked);
 };
 // The browser lets a page hold Back only after the person has used the page since the last hold, hence the click before each one.
 await open();await placeHistory();await enter();await code().click();
 await traverse("back",true);await answer(false);assert.equal(at(),"/history/editor");assert.equal(await code().inputValue(),"SYN.1");assertions++;
 // Leaving after the question loads the earlier address again, with nothing of the draft.
 await code().click();await traverse("back",true);await answer(true);await page.waitForURL(url=>new URL(url).pathname==="/history/list");await page.locator("#dg-lang").waitFor();assert.equal(await code().count(),0);assertions++;
 // Forward: without unsaved work it is free, with unsaved work it is asked about.
 await choose();await placeHistory();await page.locator('section[data-screen-id="M05-S03"] h1').click();await traverse("back",false);await noDialog();assert.equal(at(),"/history/list");assertions++;
 await enter();await code().click();await traverse("forward",true);await answer(false);assert.equal(at(),"/history/list");assert.equal(await code().inputValue(),"SYN.1");assertions++;
 await code().click();await traverse("forward",true);await answer(true);await page.waitForURL(url=>new URL(url).pathname==="/history/editor");await page.locator("#dg-lang").waitFor();assert.equal(await code().count(),0);assertions++;
 // Hash history leaves the current editor in place and needs no question.
 await choose();await enter();await page.evaluate(()=>history.pushState({},"","/history/editor#synthetic-anchor"));await code().click();
 await traverse("back",false);await noDialog();assert.equal(at(),"/history/editor");assert.equal(await code().inputValue(),"SYN.1");assertions++;
 // A pending command holds its own context even when the browser Back button is used.
 await placeHistory();hold=defer();const sent=commands.length;await save();await page.waitForFunction(()=>document.querySelector("#dg-code").matches(":disabled"));
 await traverse("back",true);await noDialog();assert.equal(at(),"/history/editor");
 hold.resolve();hold=null;await page.getByText("Saved.",{exact:true}).waitFor();assert.equal(commands.length,sent+1);assertions++;

 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"synthetic_api_fixture_real_react_chrome",assertions,dialogs,nativeDialogs,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveHospitalIntegration:false}));await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
