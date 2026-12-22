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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-pharmacy-ui-"));
const source=path.join(root,"apps/web/components/pharmacy/PharmacyWorkbench.tsx"),reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const O="11111111-1111-4111-8111-111111111111",D="22222222-2222-4222-8222-222222222222",D2="33333333-3333-4333-8333-333333333333";
let browser,assertions=0,readHold=null,postHold=null,denial=0,status="AUTHORIZED",oldRead=false;
let stopStatus="PENDING",stopAttempts=0;
const commands=[],errors=[];const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
try{
 const loader=path.join(temporary,"loader.cjs"),cssLoader=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(cssLoader,'module.exports=function(){return "export default new Proxy({},{get:(_,key)=>String(key)});";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({onClick,...props}){return React.createElement("a",{...props,onClick:event=>{onClick?.(event);if(!event.defaultPrevented&&props.href?.startsWith("/workforce/pharmacy/")){event.preventDefault();window.__navigate(props.href);}}});};`);
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {screenIdForHref} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs"))};import {PharmacyWorkbench} from ${JSON.stringify(source)};function Fixture(){const [screen,setScreen]=useState("M13-S01");window.__navigate=href=>{const id=screenIdForHref(href);if(!id||!id.startsWith("M13-"))throw Error("Unknown pharmacy fixture task");history.pushState(null,"",href);setScreen(id);};return <PharmacyWorkbench key={screen} screen={screen}/>;}createRoot(document.getElementById("root")).render(<Fixture/>);`);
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
  if(request.method()==="POST"){commands.push({route:rel,body:request.postDataJSON()});if(postHold)await postHold.promise;
   if(rel==="exceptions/"+O+"/resolution"){stopStatus=++stopAttempts===1?"PENDING":"CONFIRMED";await answer(route,200,{exceptionId:O,dispenseId:D,status:"RESOLVED",stopConfirmationStatus:stopStatus});return;}
   await answer(route,200,{dispenseId:D,status:"RESERVED"});return;}
  if(rel==="queue"){await answer(route,200,[{orderRef:O,patientLabel:"SYNTHETIC PATIENT",productCode:"SYNTHETIC_PRODUCT",quantity:"2",unit:"UNIT",priority:"ROUTINE",latestDispenseStatus:"RESERVED"}]);return;}
  if(rel===`orders/${O}/dispenses`){await answer(route,200,[{orderRef:O,dispenseId:D,productCode:"SYNTHETIC_PRODUCT",batchId:D2,quantity:"2",unit:"UNIT",status:"AUTHORIZED"}]);return;}
  if(rel===`dispenses/${D}`||rel===`dispenses/${D2}`){const id=rel.split("/")[1],snapshot={dispenseId:id,status,orderVersion:1,tickets:[],decision:[{outcome:"AUTHORIZED"}],stopRequested:false};if(id===D&&oldRead&&readHold)await readHold.promise;await answer(route,200,snapshot);return;}
  if(rel==="exceptions"){await answer(route,200,[{exceptionId:O,dispenseId:D,kind:"STOP_REQUESTED",status:"RESOLVED",stopConfirmationStatus:stopStatus}]);return;}
  if(rel==="stock"||rel==="movements"){await answer(route,200,[]);return;}
  await answer(route,404,{error:"fixture_missing"});
 });
 await page.goto("https://fixture.invalid/");await page.addStyleTag({content:(await readFile(path.join(root,"apps/web/app/globals.css"),"utf8"))+"\n"+(await readFile(path.join(root,"apps/web/components/pharmacy/pharmacy.module.css"),"utf8"))});await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 const main=()=>page.locator('main[data-testid^="pharmacy-"]');
 await page.getByText("SYNTHETIC PATIENT",{exact:true}).waitFor();await page.getByRole("link",{name:"Open dispensing workbench",exact:true}).click();
 await page.waitForFunction(id=>document.querySelector("#pw-order")?.value===id,O);assert.equal(await page.locator("#pw-product").inputValue(),"SYNTHETIC_PRODUCT");assert.equal(await page.locator("#pw-qty").inputValue(),"2");assert.equal(new URL(page.url()).search,"");assertions++;
 await page.locator("#pw-loc").fill("SYNTHETIC_LOCATION");postHold=defer();await page.getByRole("button",{name:"Reserve selected stock",exact:true}).click();await page.waitForFunction(()=>document.querySelector("fieldset").disabled,{},{timeout:3000}).catch(async()=>{throw Error(JSON.stringify({commands,errors,text:await main().innerText()}));});assert.equal(await page.locator("#pw-product").isDisabled(),true);postHold.resolve();postHold=null;await page.waitForFunction(()=>!document.querySelector("fieldset").disabled);assert.equal(commands.length,1);assert.equal(commands[0].route,"dispenses");assertions++;
 await page.getByRole("link",{name:"Review release",exact:true}).click();await page.getByRole("link",{name:"Continue to handover",exact:true}).waitFor();assert.equal(await page.locator("#pr-id").inputValue(),D);assertions++;
 await page.getByRole("link",{name:"Continue to handover",exact:true}).click();await page.locator("#ph-r").waitFor();assert.equal(await page.locator("#ph-id").inputValue(),D);await page.locator("#ph-r").fill("SYNTHETIC RECIPIENT");assertions++;
 // An out-of-order read must not restore D under the newly selected D2.
 readHold=defer();oldRead=true;await page.getByRole("button",{name:"Load",exact:true}).click();await page.locator("#ph-id").fill(D2);await page.locator("#ph-r").waitFor();readHold.resolve();readHold=null;oldRead=false;await page.waitForTimeout(100);assert.equal(await page.locator("#ph-id").inputValue(),D2);assert.equal(await page.locator("#ph-r").inputValue(),"");assert.equal(await page.getByText(D,{exact:true}).count(),0);assertions++;
 denial=401;await page.getByRole("button",{name:"Load",exact:true}).click();await page.getByRole("alert").waitFor();assert.equal(await page.locator("#ph-r").count(),0);assert.equal(await page.locator("fieldset").count(),0);assert.equal(await page.getByText("SYNTHETIC RECIPIENT",{exact:true}).count(),0);assertions++;
 denial=0;status="CONSUME_PENDING";await page.evaluate(()=>window.__navigate("/workforce/pharmacy/clinical-release-review"));await page.locator("#pr-id").fill(D);await page.getByRole("button",{name:"Look up status by dispense ID",exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"Consume release authorization",exact:true}).count(),0);assert.equal(await page.getByRole("link",{name:"Continue to handover",exact:true}).count(),0);assert.match(await main().innerText(),/Outcome unknown: do not hand over/);assertions++;
 denial=403;await page.getByRole("button",{name:"Load",exact:true}).click();await page.getByRole("alert").waitFor();assert.equal(await page.locator("fieldset").count(),0);assertions++;
 denial=0;await page.evaluate(()=>window.__navigate("/workforce/pharmacy/dispensing-exceptions"));
 await page.getByText("Stop confirmation pending",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Select",exact:true}).click();
 assert.equal(await page.getByRole("button",{name:"Submit reconciled outcome"}).isDisabled(),true);
 await page.getByRole("button",{name:"Retry stop confirmation"}).click();
 await page.getByRole("status").filter({hasText:"Stop confirmation pending"}).waitFor();
 assert.equal(stopAttempts,1);assertions++;
 await page.getByLabel("Language",{exact:false}).selectOption("fr");
 await page.getByRole("button",{name:"Sélectionner",exact:true}).click();
 await page.getByRole("button",{name:"Réessayer la confirmation de l’arrêt"}).click();
 await page.getByText("Arrêt confirmé",{exact:true}).waitFor();
 assert.equal(stopAttempts,2);assert.equal(commands.slice(-2).every(c=>c.route==="exceptions/"+O+"/resolution"),true);assertions++;
 await page.evaluate(()=>window.__navigate("/workforce/pharmacy/dispensing-queue"));await page.getByText("SYNTHETIC PATIENT",{exact:true}).waitFor();await page.getByLabel(/Language|Langue/).selectOption("fr");await page.getByRole("heading",{name:"File de dispensation",exact:true}).waitFor();assertions++;
 for(const width of [320,768,1024,1440]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);const measured=await page.evaluate(()=>({body:getComputedStyle(document.querySelector("main")).fontSize,label:getComputedStyle(document.querySelector(".lang")).fontSize,select:getComputedStyle(document.querySelector(".lang select")).fontSize,button:getComputedStyle(document.querySelector("main button")).fontSize,table:getComputedStyle(document.querySelector("table")).fontSize}));assert.deepEqual(measured,{body:"16px",label:"14px",select:"16px",button:"16px",table:"16px"});assertions++;}
 stylesheets.verify(); assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"synthetic_API_fixture_real_React_Chrome_no_clinical_DB",assertions,syntheticPOSTs:commands.length,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveClinicalIntegration:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
