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
const P="11111111-1111-4111-8111-111111111111",P2="22222222-2222-4222-8222-222222222222",E="33333333-3333-4333-8333-333333333333",D="44444444-4444-4444-8444-444444444444";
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
 if(url.pathname==="/"){res.setHeader("content-type","text/html");res.end('<html><body><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
 if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
 if(url.pathname==="/api/registry/proxy/page"){reply(res,200,{items:[P,P2].map(patientId=>({patientId,patientNumber:NUMBERS[patientId],identityStatus:"VERIFIED"}))});return;}
 if(url.pathname.startsWith("/api/registry/proxy/read/")){const patientId=url.pathname.split("/").at(-1);reply(res,200,{patientId,patientNumber:NUMBERS[patientId],legalName:"SYNTHETIC",dateOfBirth:null});return;}
 if(url.pathname.startsWith("/api/beds/proxy/encounter-worklist-patient/")){reply(res,200,{items:[{patientId:P,encounterId:E,stage:"ACTIVE",revision:1}]});return;}
 if(url.pathname.startsWith("/api/diagnoses/proxy/lineage/")){const snapshot=structuredClone(persisted);if(readHold)await readHold.promise;reply(res,200,{diagnoses:snapshot});return;}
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
 const context=await browser.newContext();const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));const navigationMessages=[];let accept=true;page.on("dialog",async d=>{dialogs++;navigationMessages.push(d.message());await(accept?d.accept():d.dismiss());});
 // Use the editor's visible selector for each scenario; never erase shared preferences.
 const selectLanguage=async language=>{
  const selector=page.locator("main select").first();await selector.waitFor();
  if(await selector.inputValue()!==language)await selector.selectOption(language);
  await page.locator(`main[lang="${language}"]`).waitFor();
 };
 const open=async(language="en")=>{await page.goto(`http://127.0.0.1:${server.address().port}`);await selectLanguage(language);await page.locator("#dg-pat option").filter({hasText:NUMBERS[P]}).waitFor({state:"attached"});await page.locator("#dg-pat").selectOption(P);await page.locator("#dg-enc option").filter({hasText:E.slice(0,8)}).waitFor({state:"attached"});await page.locator("#dg-enc").selectOption(E);await page.getByRole("button",{name:language==="fr"?"Charger les diagnostics":"Load diagnoses",exact:true}).click();await page.getByRole("button",{name:language==="fr"?"Enregistrer le diagnostic":"Record diagnosis",exact:true}).isEnabled();};
 const enter=async()=>{await page.locator("#dg-code").fill("SYN.1");await page.locator("#dg-disp").fill("Synthetic diagnosis");};
 const save=()=>page.getByRole("button",{name:"Record diagnosis",exact:true}).click();
 await open();await enter();accept=false;await page.locator("#dg-pat").selectOption(P2);assert.equal(await page.locator("#dg-pat").inputValue(),P);assert.equal(await page.locator("#dg-code").inputValue(),"SYN.1");assertions++;
 status=503;await save();await page.getByRole("status").filter({hasText:"synthetic_refusal"}).waitFor();assert.equal(await page.locator("#dg-code").inputValue(),"SYN.1");assertions++;
 hold=defer();await save();await page.waitForFunction(()=>document.querySelector("#dg-code").matches(":disabled"));assert.equal(await page.locator("#dg-pat").isDisabled(),true);hold.resolve();hold=null;await page.getByText("The server accepted the action.",{exact:true}).waitFor();assert.deepEqual(commands[0],commands[1]);assert.equal(ledger.size,1);assert.equal(await page.locator("#dg-code").inputValue(),"");assertions++;
 await page.getByRole("button",{name:/^Select /}).click();accept=true;await page.locator("#dg-pat").selectOption(P2);assert.equal(await page.getByRole("button",{name:"Correct (supersede) selected",exact:true}).isDisabled(),true);assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);assertions++;
 await open();await enter();invalid=true;await save();await page.getByRole("status").filter({hasText:"The service gave no usable answer. Check the record before trying again."}).waitFor();assert.equal(await page.locator("#dg-code").inputValue(),"SYN.1");assertions++;
 for(const denied of [401,403,404]){status=denied;await save();await page.getByRole("status").filter({hasText:"synthetic_refusal"}).waitFor();assert.equal(await page.locator("#dg-code").inputValue(),"");assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);assert.equal(await page.evaluate(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),false,"scope denial clears the unsaved navigation state");assertions++;if(denied!==404){await open();await enter();}}
 await open();readHold=defer();await page.getByRole("button",{name:"Load diagnoses",exact:true}).click();await page.locator("#dg-pat").selectOption(P2);readHold.resolve();readHold=null;await page.waitForTimeout(150);assert.equal(await page.getByText("Synthetic diagnosis",{exact:true}).count(),0);assert.equal(await page.getByRole("button",{name:"Record diagnosis",exact:true}).isDisabled(),true);assertions++;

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
  await open(language);await enter(); await installNavigationLinks();accept=false;
  for(const keyboard of [false,true]){
   const before=dialogs;if(keyboard){await page.locator("#navigation-spa").focus();await page.keyboard.press("Enter");}else await page.locator("#navigation-spa").click();
   assert.equal(dialogs-before,1);assert.match(navigationMessages.at(-1),language==="fr"?/^Des modifications/:/^You have unsaved/);assert.equal(new URL(page.url()).pathname,"/");assert.equal(await page.locator("#dg-code").inputValue(),"SYN.1");assertions++;
  }
  const ownBefore=dialogs;await page.locator("[data-m05-task-links] a").first().click();assert.equal(dialogs-ownBefore,1);assert.equal(await page.locator("#dg-code").inputValue(),"SYN.1");assertions++;
  const safeBefore=dialogs;await page.locator("#navigation-blank").click();await page.locator("#navigation-spa").dispatchEvent("click",{button:0,ctrlKey:true});await page.locator("#navigation-hash").click();assert.equal(dialogs,safeBefore);assert.equal(await page.locator("#dg-code").inputValue(),"SYN.1");await page.evaluate(()=>history.replaceState({},"","/"+location.search));assertions++;
  const reloadBefore=dialogs;await page.reload({timeout:3000}).catch(()=>{});assert.equal(dialogs-reloadBefore,1,"cancelled refresh uses one native unload warning");assert.equal(await page.locator("#dg-code").inputValue(),"SYN.1");assertions++;
  accept=true; const nativeBefore=dialogs;await page.locator("#navigation-native").click();assert.equal(new URL(page.url()).pathname,"/synthetic-native-target");assert.equal(dialogs-nativeBefore,1,"one custom prompt, no second native unload prompt");assertions++;
 }
 // The previous French case left through a real native link; a new editor keeps that preference.
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.locator('main[lang="fr"]').waitFor();
 assert.equal(await page.locator("main select").first().inputValue(),"fr","French persists across native navigation back to the editor");assert.equal(await page.evaluate(()=>localStorage.getItem("synq_lang")),"fr");assertions++;
 await open();await enter(); await installNavigationLinks();accept=false; const language="en";hold=defer();await page.getByRole("button",{name:"Record diagnosis",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#dg-code").matches(":disabled"));
 const pendingDialogs=dialogs;await page.locator("#navigation-spa").focus();await page.keyboard.press("Enter");await page.locator("[data-m05-task-links] a").first().click();assert.equal(new URL(page.url()).pathname,"/");assert.equal(dialogs,pendingDialogs);assert.equal(await page.evaluate(()=>{const event=new Event("beforeunload",{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;}),true);assertions++;
 hold.resolve();hold=null;await page.getByText("The server accepted the action.",{exact:true}).waitFor(); accept=true;
 // Real browser Back and Forward between same-document routes.
 await open();
 await page.evaluate(() => {
  history.replaceState({}, "", "/history/list");
  history.pushState({}, "", "/history/editor");
 });
 await enter();
 const traverse = async (direction, expectedBlocked) => {
  await page.evaluate(() => {
   window.__historySeen = null;
   window.navigation.addEventListener("navigate", event => {
    queueMicrotask(() => {
     window.__historySeen = {kind:event.navigationType, blocked:event.defaultPrevented};
    });
   }, {once:true});
   document.querySelector("#dg-code").focus();
  });
  const method = direction === "back" ? "goBack" : "goForward";
  // A cancelled browser traversal has no committed navigation to wait for.
  const operation = page[method]({timeout:1500}).catch(error => {
   if (!expectedBlocked) throw error;
  });
  await page.waitForFunction(() => window.__historySeen?.kind === "traverse", null, {timeout:5000});
  await operation;
  assert.equal(await page.evaluate(() => window.__historySeen.blocked), expectedBlocked);
 };
 accept = false;
 const firstBackDialogs = dialogs;
 await traverse("back", true);
 assert.equal(dialogs, firstBackDialogs + 1);
 assert.equal(new URL(page.url()).pathname, "/history/editor");
 assert.equal(await page.locator("#dg-code").inputValue(), "SYN.1");
 assertions++;
 accept = true;
 await page.locator("#dg-code").click();
 await traverse("back", false);
 assert.equal(new URL(page.url()).pathname, "/history/list");
 assertions++;
 accept = false;
 await page.locator("#dg-code").click();
 const firstForwardDialogs = dialogs;
 await traverse("forward", true);
 assert.equal(dialogs, firstForwardDialogs + 1);
 assert.equal(new URL(page.url()).pathname, "/history/list");
 assert.equal(await page.locator("#dg-code").inputValue(), "SYN.1");
 assertions++;
 accept = true;
 await page.locator("#dg-code").click();
 await traverse("forward", false);
 assert.equal(new URL(page.url()).pathname, "/history/editor");
 assertions++;
 // Hash history leaves the current editor in place and needs no discard prompt.
 await page.evaluate(() => history.pushState({}, "", "/history/editor#synthetic-anchor"));
 await page.locator("#dg-code").click();
 accept = false;
 const hashDialogs = dialogs;
 await traverse("back", false);
 assert.equal(new URL(page.url()).pathname, "/history/editor");
 assert.equal(dialogs, hashDialogs);
 assertions++;

 // A pending command holds its own context even when the browser Back button is used.
 hold = defer();
 await save();
 await page.waitForFunction(() => document.querySelector("#dg-code").matches(":disabled"));
 const waitingDialogs = dialogs;
 await traverse("back", true);
 assert.equal(new URL(page.url()).pathname, "/history/editor");
 assert.equal(dialogs, waitingDialogs);
 hold.resolve(); hold = null;
 await page.getByText("The server accepted the action.", {exact:true}).waitFor();
 assertions++;

 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"synthetic_api_fixture_real_react_chrome",assertions,dialogs,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveHospitalIntegration:false}));await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
