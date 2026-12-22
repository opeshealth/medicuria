/* Real React/Chrome, synthetic same-origin API fixtures. No live clinical writes or acceptance claim. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {trackedStylesheets} from "./tracked_stylesheets.mjs";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-pharmacy-queue-context-"));
const source=process.env.M13_WORKBENCH_SOURCE||path.join(root,"apps/web/components/pharmacy/PharmacyWorkbench.tsx"),reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const O="a1111111-1111-4111-8111-111111111111",D="b2222222-2222-4222-8222-222222222222",D2="33333333-3333-4333-8333-333333333333";
let browser,assertions=0,readHold=null,postHold=null,denial=0,status="AUTHORIZED",oldRead=false;
const O2="44444444-4444-4444-8444-444444444444";let heldOrder="",wrongScope=false;
const commands=[],errors=[];const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
try{
 const loader=path.join(temporary,"loader.cjs"),cssLoader=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(this.resourcePath.endsWith('PharmacyWorkbench.tsx')?source.replace(' const reserve=()=>{',' globalThis.__captureOrderLoad?.(f.order,load); const reserve=()=>{').replace(' return {id:id.toLowerCase(),setId,d,load};',' globalThis.__captureDispenseLoad?.(id,load); return {id:id.toLowerCase(),setId,d,load};'):source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(cssLoader,'module.exports=function(){return "export default new Proxy({},{get:(_,key)=>String(key)});";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({onClick,...props}){return React.createElement("a",{...props,onClick:event=>{onClick?.(event);if(!event.defaultPrevented&&props.href?.startsWith("/workforce/pharmacy/")){event.preventDefault();window.__navigate(props.href);}}});};`);
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {screenIdForHref} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs"))};import {PharmacyWorkbench} from ${JSON.stringify(source)};function Fixture(){const [screen,setScreen]=useState("M13-S01");window.__navigate=href=>{const id=screenIdForHref(href);if(!id||!id.startsWith("M13-"))throw Error("Unknown pharmacy fixture task");history.pushState(null,"",href);setScreen(id);};return <PharmacyWorkbench key={screen} screen={screen}/>;}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js",publicPath:"/"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:cssLoader}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext();const page=await context.newPage();page.setDefaultTimeout(8000);page.on("pageerror",error=>errors.push(error.message));page.on("dialog",dialog=>dialog.accept());
 const answer=(route,code,value)=>route.fulfill({status:code,contentType:"application/json",body:JSON.stringify(value)});
 const stylesheets=await trackedStylesheets(root,page);
 await page.route("https://fixture.invalid/**",async route=>{
  const request=route.request(),url=new URL(request.url()),rel=url.pathname.replace("/api/pharmacy/proxy/","");
  if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"></head><body><script>window.process={env:{}}</script><div id="root"></div></body></html>'});return;}
  if(await stylesheets.serve(route,url))return;
  if(!url.pathname.startsWith("/api/pharmacy/proxy/")){await answer(route,404,{error:"fixture_missing"});return;}
  if(denial){await answer(route,denial,{error:denial===401?"authentication_required":"permission_denied"});return;}
  if(request.method()==="POST"){commands.push({route:rel,body:request.postDataJSON()});if(postHold)await postHold.promise;await answer(route,200,{dispenseId:D,status:"RESERVED"});return;}
  if(rel==="queue"){await answer(route,200,[O,O2].map((orderRef,i)=>({orderRef,patientLabel:"SYNTHETIC "+(i?"B":"A"),productCode:"SYNTHETIC_PRODUCT_"+(i?"B":"A"),quantity:"2",unit:"UNIT",priority:"ROUTINE",latestDispenseStatus:"RESERVED"})));return;}
  if(rel===`orders/${O}/dispenses`||rel===`orders/${O2}/dispenses`){const order=rel.split("/")[1];if(heldOrder===order&&readHold)await readHold.promise;await answer(route,200,[{orderRef:wrongScope?(order===O?O2:O):order,dispenseId:order===O?D:D2,productCode:order===O?"DISPENSE_A":"DISPENSE_B",batchId:D2,quantity:"2",unit:"UNIT",status:"AUTHORIZED"}]);return;}
  if(rel===`dispenses/${D}`||rel===`dispenses/${D2}`){const id=rel.split("/")[1],snapshot={dispenseId:id,status:id===D2?"RESERVED":status,orderVersion:1,tickets:[],decision:[{outcome:"AUTHORIZED"}],stopRequested:false};if(id===D&&oldRead&&readHold)await readHold.promise;await answer(route,200,snapshot);return;}
  if(rel==="exceptions"){await answer(route,200,[{exceptionId:O,dispenseId:D,kind:"SYNTHETIC_A",status:"OPEN"},{exceptionId:O2,dispenseId:D2,kind:"SYNTHETIC_B",status:"OPEN"}]);return;}
  if(rel==="stock"||rel==="movements"){await answer(route,200,[]);return;}
  await answer(route,404,{error:"fixture_missing"});
 });
 await page.goto("https://fixture.invalid/");await page.addStyleTag({content:(await readFile(path.join(root,"apps/web/app/globals.css"),"utf8"))+"\n"+(await readFile(path.join(root,"apps/web/components/pharmacy/pharmacy.module.css"),"utf8"))});await page.evaluate(()=>{window.__orderLoads={};window.__dispenseLoads={};window.__captureOrderLoad=(id,load)=>{window.__orderLoads[id]=load;};window.__captureDispenseLoad=(id,load)=>{window.__dispenseLoads[id]=load;};});await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 const main=()=>page.locator('main[data-testid^="pharmacy-"]');

 const review=()=>page.getByRole("link",{name:"Review release",exact:true});
 const load=()=>page.getByRole("button",{name:"Load",exact:true});
 const row=text=>page.getByRole("cell",{name:text,exact:true});
 const complete=order=>page.waitForResponse(response=>new URL(response.url()).pathname===`/api/pharmacy/proxy/orders/${order}/dispenses`);
 const settle=async response=>{await response.finished();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
 const open=async index=>{await page.getByRole("link",{name:"Open dispensing workbench",exact:true}).nth(index).click();await row(index?"DISPENSE_B":"DISPENSE_A").waitFor();};
 await page.getByText("SYNTHETIC A",{exact:true}).waitFor();await open(0);
 assert.equal(await page.locator("#pw-order").inputValue(),O);assert.equal(await review().count(),1);assertions++;
 // Order-bound drafts must not become a different prescription's payload.
 const boundFields={"pw-product":"DRAFT_PRODUCT_A","pw-qty":"7","pw-unit":"DRAFT_UNIT_A","pw-loc":"DRAFT_LOCATION_A","pw-sub":D,"pw-subp":"DRAFT_SUB_PRODUCT_A","pw-subr":"DRAFT_REASON_A","pw-subi":D2,"pw-checks":"DRAFT_CHECK_A"};
 for(const [id,value] of Object.entries(boundFields))await page.locator("#"+id).fill(value);
 await page.locator("#pw-order").fill(O.toUpperCase());for(const [id,value] of Object.entries(boundFields))assert.equal(await page.locator("#"+id).inputValue(),value,"same normalized order lost draft");assert.equal(await review().count(),1);assertions++;
 // Editing context must synchronously remove the previously verified record links.
 await page.locator("#pw-disp").fill(D);
 await page.locator("#pw-order").fill(O2);
 assert.equal(await page.locator("#pw-disp").inputValue(),"");
 for(const id of Object.keys(boundFields))assert.equal(await page.locator("#"+id).inputValue(),"",id+" retained A draft under B");
 assert.equal(await review().count(),0,"A dispense remains actionable under edited B order");
 assert.equal(await row("DISPENSE_A").count(),0);assertions++;
 await load().click();await row("DISPENSE_B").waitFor();assert.equal(await review().count(),1);assertions++;
 await page.evaluate(id=>window.__orderLoads[id](),O);assert.equal(await row("DISPENSE_B").count(),1);assertions++;
 // A delayed A read must never replace a newer matched B read.
 readHold=defer();heldOrder=O;await page.locator("#pw-order").fill(O);const startA=page.waitForRequest(request=>new URL(request.url()).pathname===`/api/pharmacy/proxy/orders/${O}/dispenses`);await load().click();await startA;
 await page.locator("#pw-order").fill(O2);await load().click();await row("DISPENSE_B").waitFor();const late=complete(O);readHold.resolve();await settle(await late);readHold=null;heldOrder="";
 assert.equal(await row("DISPENSE_A").count(),0);assert.equal(await row("DISPENSE_B").count(),1);assertions++;
 // An obsolete callback must not invalidate the current B request's ticket.
 await page.locator("#pw-order").fill(O);await load().click();await row("DISPENSE_A").waitFor();readHold=defer();heldOrder=O2;await page.locator("#pw-order").fill(O2);const pendingB=page.waitForRequest(request=>new URL(request.url()).pathname===`/api/pharmacy/proxy/orders/${O2}/dispenses`);await load().click();await pendingB;await page.evaluate(id=>window.__orderLoads[id](),O);const finishedB=complete(O2);readHold.resolve();await settle(await finishedB);readHold=null;heldOrder="";await row("DISPENSE_B").waitFor();assertions++;
 // Invalidating the input while a request is pending also invalidates its result.
 readHold=defer();heldOrder=O;await page.locator("#pw-order").fill(O);const pending=page.waitForRequest(request=>new URL(request.url()).pathname===`/api/pharmacy/proxy/orders/${O}/dispenses`);await load().click();await pending;await page.locator("#pw-order").fill("");const cleared=complete(O);readHold.resolve();await settle(await cleared);readHold=null;heldOrder="";assert.equal(await review().count(),0);assertions++;
 wrongScope=true;await page.locator("#pw-order").fill(O2);const wrong=complete(O2);await load().click();await settle(await wrong);assert.equal(await review().count(),0);assert.equal(await row("DISPENSE_B").count(),0);wrongScope=false;assertions++;
 for(const statusCode of [401,403,404]){
  denial=0;await page.evaluate(()=>window.__navigate("/workforce/pharmacy/dispensing-queue"));await page.getByText("SYNTHETIC A",{exact:true}).waitFor();await open(0);
  denial=statusCode;const refused=page.waitForResponse(response=>response.status()===statusCode&&new URL(response.url()).pathname.startsWith("/api/pharmacy/proxy/"));await load().click();await settle(await refused);assert.equal(await review().count(),0);assert.equal(await row("DISPENSE_A").count(),0);assertions++;
 }
 denial=0;await page.evaluate(()=>window.__navigate("/workforce/pharmacy/dispensing-queue"));await page.getByText("SYNTHETIC A",{exact:true}).waitFor();await open(0);
 readHold=defer();heldOrder=O;const request=page.waitForRequest(request=>new URL(request.url()).pathname===`/api/pharmacy/proxy/orders/${O}/dispenses`);await load().click();await request;await page.getByRole("link",{name:"Back to the dispensing queue",exact:true}).click();await page.getByText("SYNTHETIC B",{exact:true}).waitFor();const unmounted=complete(O);readHold.resolve();await settle(await unmounted);readHold=null;heldOrder="";await open(1);assert.equal(await row("DISPENSE_A").count(),0);assert.equal(await page.locator("#pw-order").inputValue(),O2);assertions++;
 // A callback captured for dispense A must not move detail A under visible B.
 await page.evaluate(()=>window.__navigate("/workforce/pharmacy/clinical-release-review"));await page.locator("#pr-id").fill(D);await page.getByText(D,{exact:true}).waitFor();await page.locator("#pr-id").fill(D2);await page.getByText(D2,{exact:true}).waitFor();
 await page.evaluate(id=>window.__dispenseLoads[id](),D);assert.equal(await page.getByText(D,{exact:true}).count(),0,"captured A load displayed A under B");assert.equal(await page.getByText(D2,{exact:true}).count(),1);assertions++;
 // The shared detail hook must keep handover controls and draft values on one record.
 await page.evaluate(()=>window.__navigate("/workforce/pharmacy/dispensing-handover"));await page.locator("#ph-id").fill(D);await page.locator("#ph-r").waitFor();await page.locator("#ph-r").fill("DRAFT_RECIPIENT_A");await page.locator("#ph-c").fill("DRAFT_CHECK_A");await page.locator("#ph-q").fill("2");await page.locator("#ph-a").check();
 await page.locator("#ph-id").fill(D.toUpperCase());assert.equal(await page.locator("#ph-r").inputValue(),"DRAFT_RECIPIENT_A");assert.equal(await page.locator("#ph-a").isChecked(),true);assertions++;
 await page.locator("#ph-id").fill(D2);await page.locator("#ph-r").waitFor();assert.equal(await page.locator("#ph-r").inputValue(),"");assert.equal(await page.locator("#ph-c").inputValue(),"");assert.equal(await page.locator("#ph-q").inputValue(),"");assert.equal(await page.locator("#ph-a").isChecked(),false);assert.equal(await page.getByRole("button",{name:"Confirm physical handover",exact:true}).isDisabled(),true);
 await page.evaluate(id=>window.__dispenseLoads[id](),D);assert.equal(await page.getByRole("button",{name:"Confirm physical handover",exact:true}).isDisabled(),true);assertions++;
 // The discrepancy evidence is bound to its selected dispensing reference.
 await page.evaluate(()=>window.__navigate("/workforce/pharmacy/dispensing-exceptions"));await page.locator("#pe-d").fill(D);await page.locator("#pe-e").fill("DRAFT_EVIDENCE_A");await page.locator("#pe-d").fill(D2);assert.equal(await page.locator("#pe-e").inputValue(),"","exception evidence crossed dispensing context");assertions++;
 await page.getByRole("button",{name:"Select",exact:true}).nth(0).click();await page.locator("#pe-e").fill("DRAFT_EXCEPTION_A");await page.getByRole("button",{name:"Select",exact:true}).nth(1).click();assert.equal(await page.locator("#pe-e").inputValue(),"");assertions++;
 stylesheets.verify();assert.equal(commands.length,0);assert.deepEqual(errors,[]);const storage=await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}));for(const id of [O,O2,D,D2])assert.equal(storage.includes(id),false);assert.equal(page.url().includes(O2),false);assertions++;
 console.log(JSON.stringify({scope:"controlled_synthetic_API_real_React_StrictMode_Chrome_queue_context",assertionGroups:assertions,clinicalWrites:commands.length,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveClinicalIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
