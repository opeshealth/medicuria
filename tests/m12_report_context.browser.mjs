/**
 * Imaging reports when the user changes request during a slow read or save, in a real browser with invented answers: a draft stays with
 * its own request and survives a failed save.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m12-context-")),artifacts=path.join(temporary,"screenshots");await mkdir(artifacts);
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(css,`module.exports=function(source){return "const style=document.createElement('style');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};`);

 // Only framework navigation is substituted; actual shell, home, status filtering, language synchronization and CSS are imported.
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);event.preventDefault();}},children);});`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;const router={push(){},replace(){},refresh(){},back(){},forward(){},prefetch(){}};exports.useRouter=()=>router;exports.useSearchParams=()=>new URLSearchParams(window.location.search);');
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {ImagingWorkbench} from ${JSON.stringify(path.join(root,"apps/web/components/imaging/ImagingWorkbench.tsx"))};createRoot(document.getElementById("root")).render(<React.StrictMode><a id="outside" href="/outside">Outside workspace</a><ImagingWorkbench screen="M12-S06"/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",P="33333333-3333-4333-8333-333333333333",V="44444444-4444-4444-8444-444444444444";const commands=[],holds=new Map();let deny=0,denyCode="synthetic_scope_denied",mismatch=false,postHold=null,postFailure=0,postCode="synthetic_unavailable"; const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
 const detail=id=>({requestId:id,accessionNumber:id===A?"SYNTHETIC-A":"SYNTHETIC-B",patientId:P,procedureCode:"SYNTHETIC",procedureDisplay:"Synthetic procedure",modalityCode:"XR",priority:"ROUTINE",screeningState:"CLEARED",lifecycleState:"ACQUIRED",version:1,cancelledAt:null,bookings:[],acquisition:null,reports:[],events:[]});
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});const context=await browser.newContext(),page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));const dialogs=[];page.on("dialog",dialog=>{dialogs.push(dialog.message());return dialog.accept();});page.setDefaultTimeout(8000);await page.setViewportSize({width:1280,height:2600});
 await page.route("https://fixture.invalid/**",async route=>{const request=route.request(),url=new URL(request.url());if(!url.pathname.startsWith("/api/")){await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body><script>window.process={env:{}}</script><div id="root"></div></body></html>'});return;}
 if(request.method()==="POST"){commands.push({path:url.pathname,body:request.postDataJSON()});if(postHold)await postHold.promise;await route.fulfill({status:postFailure||200,contentType:"application/json",body:JSON.stringify(postFailure?{error:postCode}:{status:"RECORDED"})});return;}
 const id=url.pathname.split("/").pop();
 if(url.pathname.endsWith("/worklists/requests")){await route.fulfill({contentType:"application/json",body:JSON.stringify({items:[A,B].map(x=>({...detail(x),requestId:x}))})});return;}
 if(url.pathname.endsWith("/config/critical-finding-definitions")){await route.fulfill({contentType:"application/json",body:JSON.stringify({items:[{configId:V,configKey:"SYNTHETIC",version:1,status:"ACTIVE"}]})});return;}
 if(url.pathname.startsWith("/api/registry/")){await route.fulfill({status:403,contentType:"application/json",body:"{}"});return;}
 const hold=holds.get(id);if(hold)await hold.promise;await route.fulfill({status:hold?.status||deny||200,contentType:"application/json",body:JSON.stringify(hold?.status||deny?{error:denyCode}:detail(mismatch?A:id))});
 });
 const start=async()=>{await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});};
 const name=id=>id===A?"SYNTHETIC-A":"SYNTHETIC-B",report=/^(Write report|Rédiger le compte rendu)$/;
 // The report opens in front of the list of examinations.
 const load=async id=>page.getByRole("row").filter({hasText:name(id)}).getByRole("button",{name:report}).click();
 const sheet=()=>page.locator("dialog[open]"),gone=()=>page.waitForFunction(()=>!document.querySelector("dialog[open]"));
 const shown=async id=>{await page.locator("#im-fi").waitFor();assert.ok((await sheet().innerText()).includes(name(id)));};
 const close=()=>sheet().getByRole("button",{name:/^(Close|Fermer)$/}).last().click();
 const question=()=>page.locator("[data-in-front-question]"),answer=async words=>{await question().getByRole("button",{name:words,exact:true}).click();await question().waitFor({state:"detached"});};
 const text={"im-fi":"SYNTHETIC PRIVATE A","im-im":"SYNTHETIC IMPRESSION A","im-cm":"SYNTHETIC COMPARISON A"};
 const kept=async()=>{for(const [id,value] of Object.entries(text))assert.equal(await page.locator("#"+id).inputValue(),value,id);assert.equal(await page.locator("#im-cr").isChecked(),true);assert.equal(await page.locator("#im-cd").inputValue(),V);};
 await start();await load(A);await shown(A);for(const [id,value] of Object.entries(text))await page.locator("#"+id).fill(value);await page.locator("#im-cr").check();await page.locator("#im-cd").selectOption(V);
 // Closing with unsaved text asks, in the page's own words; staying keeps every value.
 await close();await question().waitFor();await question().locator("button").first().click();await question().waitFor({state:"detached"});await shown(A);await kept();assertions++;
 // A link of the page behind asks as well and does not leave.
 await page.evaluate(()=>document.querySelector("#outside").click());await page.locator("dialog[open] button").first().waitFor();await page.waitForTimeout(50);assert.equal(new URL(page.url()).pathname,"/");
 const leaving=page.locator("dialog[open]").last();await leaving.locator("button").filter({hasText:/^(Cancel|Keep editing|Stay|Annuler)$/}).first().click();assert.equal(new URL(page.url()).pathname,"/");await kept();assertions++;
 // Discarding clears everything typed: the other record starts empty.
 await close();await question().waitFor();await answer("Discard");await gone();await load(B);await shown(B);for(const id of Object.keys(text))assert.equal(await page.locator("#"+id).inputValue(),"");assert.equal(await page.locator("#im-cr").isChecked(),false);assert.equal(await page.locator("#im-cd").count(),0);assertions++;
 await close();await gone();
 // A slow answer for A never opens over B, whether it is a record or a refusal.
 const first=defer();holds.set(A,first);await load(A);await load(B);await shown(B);first.resolve();holds.delete(A);await page.waitForTimeout(80);await shown(B);assert.equal((await sheet().innerText()).includes("SYNTHETIC-A"),false);await close();await gone();assertions++;
 const deniedOld=defer();deniedOld.status=403;holds.set(A,deniedOld);await load(A);await load(B);await shown(B);await page.locator("#im-fi").fill("SYNTHETIC NEWER B");deniedOld.resolve();holds.delete(A);await page.waitForTimeout(80);assert.equal(await page.locator("#im-fi").inputValue(),"SYNTHETIC NEWER B");await shown(B);assertions++;
 // While the draft is being saved nothing can be edited, closed or left.
 await page.locator("#im-im").fill("SYNTHETIC IMPRESSION B");postHold=defer();const save=()=>sheet().getByRole("button",{name:/^(Save as new draft|Save draft|Enregistrer.*brouillon)$/}).click();await save();await page.waitForFunction(()=>document.querySelector("#im-fi").matches(":disabled"));await page.keyboard.press("Escape");await page.evaluate(()=>document.querySelector("#outside").click());await page.waitForTimeout(50);assert.equal(new URL(page.url()).pathname,"/");await shown(B);postHold.resolve();postHold=null;await page.waitForFunction(()=>{const input=document.querySelector("#im-fi");return input&&!input.matches(":disabled");});assert.equal(commands.length,1);assert.ok(commands[0].path.endsWith(`/requests/${B}/reports`));assert.deepEqual({...commands[0].body,commandId:"CHECKED"},{commandId:"CHECKED",findings:"SYNTHETIC NEWER B",impression:"SYNTHETIC IMPRESSION B",comparison:"",criticalFinding:false});assertions++;
 await page.locator("#im-fi").fill("SYNTHETIC RETAIN ON FAILURE");postFailure=503;await save();await sheet().getByText(/synthetic_unavailable/).first().waitFor();assert.equal(await page.locator("#im-fi").inputValue(),"SYNTHETIC RETAIN ON FAILURE");assert.equal(await page.locator("#im-fi").isDisabled(),false);assertions++;
 // A sign-in that ended keeps the report for the same person, unsaved; another person who takes the screen finds neither the record nor the text.
 {await page.locator("#im-fi").fill("SYNTHETIC KEPT ON SIGN-IN END");postFailure=401;postCode="synthetic_scope_denied";await save();await page.getByText(/Your sign-in has ended/).first().waitFor();assert.equal(await page.locator("#im-fi").inputValue(),"SYNTHETIC KEPT ON SIGN-IN END");postFailure=0;
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent("medicuria:session-reset",{detail:{samePerson:false}})));await page.locator("#im-fi").waitFor({state:"detached"});assert.equal((await page.locator("body").innerText()).includes("SYNTHETIC KEPT"),false);await start();await load(B);await shown(B);assert.equal(await page.locator("#im-fi").inputValue(),"");assertions++;}
 // Losing the module takes the record and the typed text off the page.
 for(const [status,code] of [[503,"module_not_authorized"]]){await page.locator("#im-fi").fill("SYNTHETIC SCRUB ON LOSS");postFailure=status;postCode=code;await save();await page.locator("#im-fi").waitFor({state:"detached"});assert.equal(await page.getByText("SYNTHETIC-B").count(),0);postFailure=0;await start();await load(B);await shown(B);assert.equal(await page.locator("#im-fi").inputValue(),"");assertions++;}
 await close();await gone();
 for(const status of [403,404]){deny=status;await load(B);await page.getByRole("status").filter({hasText:/\S/}).first().waitFor();assert.equal(await page.locator("#im-fi").count(),0);deny=0;assertions++;}
 mismatch=true;await load(B);await page.waitForTimeout(80);assert.equal(await page.locator("#im-fi").count(),0);assert.equal(await page.locator("dialog[open]").count(),0);mismatch=false;assertions++;
 // The same questions in French.
 await page.locator("#im-lang").selectOption("fr");await load(A);await shown(A);await page.locator("#im-fi").fill("SYNTHETIC FR");await close();assert.match(await question().innerText(),/abandonner ce texte/);await answer("Abandonner");await gone();assertions++;
 assert.deepEqual(dialogs.filter(x=>x),[],"the page asks in its own dialog");
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"actual_React_StrictMode_M12_request_report_context",assertions,syntheticPOSTs:commands.length,liveClinicalIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
