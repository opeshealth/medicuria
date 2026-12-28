// Diagnostics role homes in a real browser: the client component reads mocked BFF responses (page.route), at desktop, tablet and phone widths, EN and FR.
// Checks: rows render, no horizontal overflow, no text under the v2.2 14px minimum, failures are never shown as zero, and every link is a canonical /workforce/clinical/<SCREEN_ID>.
// Screenshots go to MEDICURIA_UI_ARTIFACT_DIR (or a temporary folder).
import assert from "node:assert/strict";
import {screenIdForHref} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import {createRequire} from "node:module";
import {mkdtemp,mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-diagnostics-"));
const shots=process.env.MEDICURIA_UI_ARTIFACT_DIR?path.join(process.env.MEDICURIA_UI_ARTIFACT_DIR,"diagnostics-dashboards"):path.join(temporary,"shots");
await mkdir(shots,{recursive:true});
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const today=new Date(),day=n=>new Date(today.getTime()+n*86400000).toISOString().slice(0,10),at=m=>new Date(today.getTime()+m*60000).toISOString();
// SYNTHETIC fixture rows in the shapes the services return (pharmacy-core, clinical-core lab/imaging, operations-core M15/M22).
const MOCKS={
 "/api/pharmacy/proxy/queue":[
  {orderRef:"7b0c…01",patientLabel:"SYNTHETIC Patient A",productCode:"AMOXICILLIN_500_CAP",quantity:21,unit:"cap",priority:"ROUTINE",status:"ACTIVE",dispenseCount:0,latestDispenseStatus:null},
  {orderRef:"7b0c…02",patientLabel:"SYNTHETIC Patient B",productCode:"CEFTRIAXONE_1G_INJ",quantity:1,unit:"vial",priority:"STAT",status:"ACTIVE",dispenseCount:1,latestDispenseStatus:"RELEASE_REQUESTED"},
  {orderRef:"7b0c…03",patientLabel:"SYNTHETIC Patient C",productCode:"MORPHINE_10MG_INJ",quantity:2,unit:"amp",priority:"URGENT",status:"ACTIVE",dispenseCount:1,latestDispenseStatus:"AUTHORIZED"},
  {orderRef:"7b0c…04",patientLabel:"SYNTHETIC Patient D",productCode:"PARACETAMOL_1G_TAB",quantity:8,unit:"tab",priority:"ROUTINE",status:"ACTIVE",dispenseCount:0,latestDispenseStatus:null}],
 "/api/pharmacy/proxy/exceptions":[{exceptionId:"e1",dispenseId:"d1",kind:"STOP_REQUESTED",status:"OPEN",openedAt:at(-50)},{exceptionId:"e2",dispenseId:"d2",kind:"UNCONFIRMED_HANDOVER",status:"OPEN",openedAt:at(-300)}],
 // Updated 2026-12-13 (pharmacy drawing): handed-over dispenses give Dispensed Today, Patients Served and Common Medicines.
 "/api/pharmacy/proxy/dispenses":[{dispenseId:"d7",orderRef:"7b0c…07",patientRef:"p7",productCode:"PARACETAMOL_500_TAB",quantity:20,unit:"tablet",status:"HANDED_OVER",stopRequested:false,reservedAt:at(-30)}],
 "/api/pharmacy/proxy/movements":[{movementId:"m1",movementType:"ADJUST_OUT",batchId:"b9",locationCode:"PHARM-MAIN",quantity:2,reasonCode:"BREAKAGE",status:"PROPOSED",proposedAt:at(-90)}],
 "/api/pharmacy/proxy/stock":[{batchId:"b1",productCode:"INSULIN_RAPID_10ML",batchNo:"LOT-221",expiryDate:day(-2),unit:"vial",status:"ACTIVE",locationCode:"FRIDGE-1",onHand:3,reserved:0,available:3},
  {batchId:"b2",productCode:"AMOXICILLIN_500_CAP",batchNo:"LOT-118",expiryDate:day(200),unit:"cap",status:"QUARANTINED",locationCode:"PHARM-MAIN",onHand:100,reserved:0,available:100}],
 "/api/operations/proxy/M22/stores/reports/reorder?limit=100":[{itemId:"i1",title:"Nitrile gloves, medium",sku:"GLV-M",reorderPoint:20,reorderQuantity:100,usableAvailable:6}],
 "/api/operations/proxy/M22/stores/reports/expiry?limit=100":[{itemId:"i2",sku:"NS-500",title:"Sodium chloride 0.9% 500 ml",lot:"NS-77",bin:"A-3",onHand:40,reserved:0,held:0,expiryDate:day(12),status:"EXPIRING",daysToExpiry:12}],
 "/api/lab/proxy/critical/open":{notifications:[{notificationId:"n1",resultId:"r1",orderId:"o1",interpretation:"Potassium 6.9 mmol/L (HH)",status:"OPEN",createdAt:at(-70),dueAt:at(-10),attempts:2,escalatedAt:at(-5)},
  {notificationId:"n2",resultId:"r2",orderId:"o2",interpretation:"Haemoglobin 5.8 g/dL (LL)",status:"OPEN",createdAt:at(-8),dueAt:at(22),attempts:0}]},
 "/api/lab/proxy/worklist":{specimens:[{specimenId:"s1",orderId:"o3",accessionNo:"LAB-24-0193",specimenTypeCode:"SERUM",receivedAt:at(-40),priority:"ROUTINE",orderStatus:"RECEIVED",enteredResults:0,verifiedResults:0},
  {specimenId:"s2",orderId:"o4",accessionNo:"LAB-24-0194",specimenTypeCode:"WHOLE_BLOOD",receivedAt:at(-12),priority:"STAT",orderStatus:"RECEIVED",enteredResults:1,verifiedResults:0}]},
 "/api/lab/proxy/orders/status/REQUESTED":{orders:[{orderId:"a",priority:"ROUTINE"},{orderId:"b",priority:"STAT"},{orderId:"c",priority:"ROUTINE"}]},
 "/api/lab/proxy/orders/status/ACCEPTED":{orders:[{orderId:"d",priority:"ROUTINE"}]},
 "/api/lab/proxy/orders/status/COLLECTED":{orders:[]},
 "/api/lab/proxy/orders/status/RECEIVED":{orders:[{orderId:"e",priority:"STAT"},{orderId:"f",priority:"ROUTINE"}]},
 "/api/lab/proxy/orders/status/PROCESSED":{orders:[{orderId:"g",priority:"ROUTINE"}]},
 "/api/lab/proxy/orders/status/RECOLLECT_REQUIRED":{orders:[{orderId:"h",priority:"ROUTINE"}]},
 "/api/imaging/proxy/worklists/requests":{items:[
  {requestId:"q1",accessionNumber:"IMG-5501",procedureDisplay:"CT head without contrast",modalityCode:"CT",priority:"STAT",lifecycleState:"ACQUIRED",createdAt:at(-35)},
  {requestId:"q2",accessionNumber:"IMG-5502",procedureDisplay:"Chest X-ray PA",modalityCode:"XR",priority:"ROUTINE",lifecycleState:"SCHEDULED",createdAt:at(-120)},
  {requestId:"q3",accessionNumber:"IMG-5503",procedureDisplay:"Abdominal ultrasound",modalityCode:"US",priority:"URGENT",lifecycleState:"REQUESTED",createdAt:at(-200)},
  {requestId:"q4",accessionNumber:"IMG-5504",procedureDisplay:"CT pulmonary angiogram",modalityCode:"CT",priority:"ASAP",lifecycleState:"ACQUIRED",createdAt:at(-60)}]},
 "/api/imaging/proxy/worklists/acquisition":{items:[{requestId:"q2",accessionNumber:"IMG-5502",procedureDisplay:"Chest X-ray PA",modalityCode:"XR",priority:"ROUTINE",createdAt:at(-120)}]},
 "/api/imaging/proxy/worklists/verification":{items:[{versionId:"v1",requestId:"q9",accessionNumber:"IMG-5490",versionNo:1,kind:"ORIGINAL",submittedAt:at(-25),criticalFinding:true},
  {versionId:"v2",requestId:"q8",accessionNumber:"IMG-5488",versionNo:2,kind:"AMENDMENT",submittedAt:at(-80),criticalFinding:false}]},
 "/api/blood-bank/proxy/units?state=AVAILABLE&limit=200":[{unitId:"u1",unitRef:"BU-0001",productCode:"RBC",groupCode:"O_NEG",state:"AVAILABLE",storageCode:"FRIDGE-B1",expiresAt:at(-60*24),expired:true},
  {unitId:"u2",unitRef:"BU-0002",productCode:"RBC",groupCode:"A_POS",state:"AVAILABLE",storageCode:"FRIDGE-B1",expiresAt:at(60*24*9),expired:false},
  {unitId:"u3",unitRef:"BU-0003",productCode:"FFP",groupCode:"AB_POS",state:"AVAILABLE",storageCode:"FREEZER-2",expiresAt:at(60*24*200),expired:false}],
 "/api/blood-bank/proxy/units?state=RESERVED&limit=200":[{unitId:"u4",unitRef:"BU-0004",productCode:"RBC",groupCode:"B_POS",state:"RESERVED",expiresAt:at(60*24*6),expired:false,reservation:{requestRef:"TXR-118",status:"ACTIVE",reactionOpen:false,bedsideChecksPassed:0}}],
 "/api/blood-bank/proxy/units?state=QUARANTINED&limit=200":[{unitId:"u5",unitRef:"BU-0005",productCode:"PLT",groupCode:"O_POS",state:"QUARANTINED",receivedAt:at(-600),expiresAt:at(60*24*3),expired:false}],
 "/api/blood-bank/proxy/units?state=RECEIVED&limit=200":[],
 "/api/blood-bank/proxy/units?state=ISSUED&limit=200":[{unitId:"u6",unitRef:"BU-0006",productCode:"RBC",groupCode:"A_NEG",state:"ISSUED",expiresAt:at(60*24*4),expired:false,reservation:{reactionOpen:true}}],
};
// The pharmacy's own medicines list and approved reorder levels: a medicine with a level and no batch at all is low.
const OWN_LEVELS={
 "/api/content/proxy/formulary?size=100&page=0":{items:[{id:"44444444-4444-4444-8444-444444444444",status:"APPROVED",productCode:"PARACETAMOL_500_TAB",productDisplayEn:"Paracetamol 500mg"}],total:1},
 "/api/pharmacy/proxy/medicine-reference/active":{references:[{productCode:"PARACETAMOL_500_TAB",reorderLevel:50}]},
};
let context,checks=0;const saved=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,'const ts=require('+JSON.stringify(require.resolve("typescript"))+');module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};');
 await writeFile(css,'module.exports=function(source){return "const style=document.createElement(\'style\');style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>String(key)});";};');
 await writeFile(link,'const React=require('+JSON.stringify(reactRoot)+');module.exports=React.forwardRef(function Link({children,...props},ref){return React.createElement("a",{...props,ref},children);});');
 await writeFile(entry,[
  'import React from "react";import{createRoot}from"react-dom/client";',
  'import '+JSON.stringify(path.join(root,"apps/web/app/globals.css"))+';',
  'import{DiagnosticsDashboard}from '+JSON.stringify(path.join(root,"apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx"))+';',
  'const q=new URLSearchParams(location.search);',
  'createRoot(document.getElementById("root")).render(<main style={{padding:"clamp(16px,3vw,48px)",maxWidth:1600,margin:"0 auto",background:"var(--canvas)"}} lang={q.get("lang")||"en"}><h1 style={{fontSize:36,color:"var(--navy)"}}>Your workspace</h1><DiagnosticsDashboard role={q.get("role")} lang={q.get("lang")||"en"} sessionKey="synthetic|facility"/></main>);'
 ].join("\n"));
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
  resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},devtool:false,performance:{hints:false}},
  (error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 context=await browser.newContext({locale:"en-GB"});
 const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 let failMode=null,medicinesRead=false;
 await page.route("https://diagnostics.fixture/**",route=>{
  const url=new URL(route.request().url()),key=url.pathname+url.search;
  assert.equal(route.request().method(),"GET","the home only reads");
  if(!url.pathname.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:'<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0"><script>window.process={env:{}}</script><div id="root"></div></html>'});
  if(failMode==="off")return route.fulfill({status:503,contentType:"application/json",body:'{"error":"module_not_authorized"}'});
  if(failMode==="partial"&&url.pathname.endsWith("/queue"))return route.fulfill({status:503,contentType:"application/json",body:'{"error":"pharmacy_unavailable"}'});
  if(failMode==="partial"&&url.pathname.includes("/M22/"))return route.fulfill({status:403,contentType:"application/json",body:'{"error":"forbidden"}'});
  const body=(failMode==="partial"&&medicinesRead?OWN_LEVELS[key]:undefined)??MOCKS[key];
  if(body===undefined)return route.fulfill({status:404,contentType:"application/json",body:'{"error":"route_denied"}'});
  return route.fulfill({contentType:"application/json",body:JSON.stringify(body)});
 });
 const open=async(role,lang,width,height=1000)=>{
  await page.setViewportSize({width,height});
  await page.goto("https://diagnostics.fixture/workforce?role="+role+"&lang="+lang);
  await page.addScriptTag({content:bundle});
  await page.locator("[data-diagnostics-home]").waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-kind="loading"],[data-home-skeleton]'));
 };
 // The work lists are tabs in one card: each list is opened and audited in turn, then the first one again for the picture.
 const audit=async label=>{
  await auditShown(label);
  const tabs=page.locator('[data-diagnostics-queue] [role="tab"]'),count=await tabs.count();
  for(let i=1;i<count;i++){await tabs.nth(i).click();await auditShown(label+" list "+(i+1));}
  if(count>1)await tabs.first().click();
 };
 // What a person can read on this home: the page as it opens, then each list under its tab.
 const everyList=async()=>{
  const home=page.locator("[data-diagnostics-home]"),tabs=page.locator('[data-diagnostics-queue] [role="tab"]'),count=await tabs.count();
  let text=await home.innerText();
  for(let i=1;i<count;i++){await tabs.nth(i).click();text+="\n"+await home.innerText();}
  if(count>1)await tabs.first().click();
  return text;
 };
 const auditShown=async label=>{
  assert.doesNotMatch(await page.locator("[data-diagnostics-home]").innerText(),/\bM\d{2}(?:-S\d{2})?\b|\bG-S\d{2}\b/,label+" shows no specification codes");
  // The owner's approved laboratory drawing uses smaller desktop type and 32px controls; every other view keeps 14px and 44px.
  // Updated 2026-12-13: the approved pharmacy drawing (5-pharmacy.html) too, from 1200px: drawn type, 24px targets (WCAG 2.2 AA), 32px row controls.
  // The approved imaging (8-imaging.html) and blood bank (16-blood-bank-mortuary.html) drawings use 11 to 13 px type too; their controls keep 44px.
  const drawnType=/^(laboratory|pharmacy|imaging|blood)/.test(label)&&page.viewportSize().width>=1200;
  const drawn=(label.startsWith("laboratory")||label.startsWith("pharmacy"))&&page.viewportSize().width>=1200;
  const pharmacyDrawn=drawn&&label.startsWith("pharmacy");
  const r=await page.evaluate(({minText,minTarget})=>{
   const small=[...document.querySelectorAll("[data-diagnostics-home] *")].filter(e=>e.childNodes.length&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)>0&&parseFloat(getComputedStyle(e).fontSize)<minText&&!e.closest("svg")).map(e=>e.tagName+":"+e.textContent.slice(0,30));
   const overlays=[...document.querySelectorAll("[data-diagnostics-home] a")].filter(e=>parseFloat(getComputedStyle(e).fontSize)===0);
   if(overlays.some(e=>!e.closest("li.tile")||!e.textContent.trim()||!e.closest("li.tile").querySelector("h3")?.textContent.trim()))throw Error("Unnamed tile overlay");
   const hrefs=[...document.querySelectorAll("[data-diagnostics-home] a")].map(a=>a.getAttribute("href"));
   // Updated 2026-12-13 (exact pharmacy drawing): a control drawn smaller keeps its drawn look and reaches the target size through an
   // invisible ::after band; the five drawn stock-alert lines (315 x 20 every 21.5 px) are the one listed conflict (FILES.md, CONFLICTS).
   const hit=e=>{const a=getComputedStyle(e,"::after");return Math.max(e.getBoundingClientRect().height,a.content&&a.content!=="none"&&a.position==="absolute"?parseFloat(a.height)||0:0);};
   // Only what is on the page now can be pressed: a control inside a closed tab has no size and is measured when its own tab is open (below).
   const targets=[...document.querySelectorAll("[data-diagnostics-home] a,[data-diagnostics-home] button")].filter(e=>e.getClientRects().length&&!(minTarget===24&&e.closest("#diag-stock li"))&&hit(e)<(e.closest("td")?32:minTarget)).map(e=>e.textContent.slice(0,30));
   return {overflow:document.documentElement.scrollWidth-innerWidth,small,hrefs,targets};
  },{minText:drawnType?10.5:14,minTarget:pharmacyDrawn?24:drawn?32:44});
  assert.ok(r.overflow<=1,label+" horizontal overflow "+r.overflow);
  assert.deepEqual(r.small,[],label+" text under 14px");
  // Updated 2026-12-13: the drawn laboratory pages have plain-word addresses of their own (lab-pages-text.ts, LAB_PAGE_ROUTES).
  const labPage=h=>/^\/workforce\/laboratory\/(results|patients|test-catalog|quality-control|equipment|reagents-and-inventory|reports|team-and-tasks|settings|stock-requests)$/.test(h);
  assert.ok(r.hrefs.length>0&&r.hrefs.every(h=>(screenIdForHref(h.split("?")[0])||labPage(h))&&!h.includes("#")&&!h.includes("/clinical/")),label+" canonical links only: "+r.hrefs.filter(h=>!/^\/workforce\/clinical\//.test(h)));
  assert.deepEqual(r.targets,[],label+" targets at least 44px");
  checks+=4;
 };
 const shot=async name=>{const file=path.join(shots,name+".png");await page.screenshot({path:file,fullPage:true});saved.push(file);};
 const expect={pharmacy:["SYNTHETIC Patient B","Nitrile gloves, medium","Stop requests to act on"],laboratory:["LAB-24-0194","Potassium 6.9 mmol/L (HH)","Overdue"],
  imaging:["CT head without contrast","IMG-5490","Critical"],bloodbank:["BU-0001","TXR-118","Transfusion reactions open"]};
 for(const role of Object.keys(expect)){
  for(const [device,width] of [["desktop",1440],["tablet",820],["phone",390]]){
   await open(role,"en",width,role==="laboratory"&&device==="desktop"?921:1000);
   const text=await everyList();
   // The drawn pharmacy desktop page has no urgent strip: its items are in the queue rows and stock alerts as drawn (below 1200px it stays).
   const pharmacyDrawn=role==="pharmacy"&&width>=1200;
   for(const s of expect[role])if(!(pharmacyDrawn&&s==="Stop requests to act on"))assert.ok(text.includes(s),role+" "+device+" shows "+s);
   if(pharmacyDrawn)assert.equal(await page.locator("[data-urgent-strip]").count(),0,"no strip above the drawn pharmacy page");
   else assert.ok(await page.locator("[data-urgent-strip] li").count()>0,role+" urgent strip");
   await audit(role+" "+device);await shot(role+"-"+device+"-en");
  }
  await open(role,"fr",1440);
  assert.match(await page.locator("[data-diagnostics-home]").innerText(),role==="pharmacy"?/File des ordonnances/:/À traiter maintenant/);await audit(role+" fr");await shot(role+"-desktop-fr");
 }
 // Keyboard: the first urgent item is reachable and shows a visible focus outline.
 await open("laboratory","en",1440);
 for(let i=0;i<6&&!(await page.evaluate(()=>!!document.activeElement?.closest("[data-urgent-strip]")));i++)await page.keyboard.press("Tab");
 assert.ok(await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle!=="none"),"focus outline visible");checks++;
 // Failures: a gated module and a mix of unavailable and denied lists are said plainly and never shown as zero.
 failMode="off";await open("laboratory","en",1440);
 let text=await page.locator("[data-diagnostics-home]").innerText();
 assert.match(text,/not switched on for this hospital/);assert.match(text,/Could not be loaded\.\s*Try again/);assert.match(text,/This does not mean there is nothing urgent/);assert.doesNotMatch(text,/Nothing waiting|No result yet|\(0\)|\b0\s*Samples/);
 assert.deepEqual([...new Set(await page.locator("[data-lab-kpi] strong").allInnerTexts())],["—"],"no figure from a failed read");checks+=4;await shot("laboratory-desktop-module-off");
 failMode="partial";await open("pharmacy","en",820);
 text=await page.locator("[data-diagnostics-home]").innerText();
 assert.match(text,/Could not be loaded\.\s*Try again/);assert.match(text,/Low Stock Items\s+—\s+No access to this list/,"without the reorder levels no figure is given");assert.doesNotMatch(text,/Store supplies|Nitrile gloves/,"closed stores show nothing");assert.doesNotMatch(text,/\(0\)/,"an unread queue is not counted as empty");assert.match(text,/INSULIN_RAPID_10ML/,"the pharmacy's own expired stock stays when the stores are closed to this role");assert.match(text,/Stop requests to act on/);checks+=4;
 await audit("pharmacy partial");await shot("pharmacy-desktop-partial-failure");
 // Low stock is counted from the pharmacy's own medicines and levels, so closed stores no longer hide it.
 medicinesRead=true;await open("pharmacy","en",820);
 await page.waitForFunction(()=>/Low Stock Items\s+1\s/.test(document.querySelector("[data-diagnostics-home]")?.innerText??""));
 text=await page.locator("[data-diagnostics-home]").innerText();
 assert.match(text,/Paracetamol 500mg\s+0 units\s+Out/,"a medicine with a level and no batch is out");assert.doesNotMatch(text,/Store supplies|Nitrile gloves/);checks+=2;
 medicinesRead=false;
 failMode=null;
 assert.deepEqual(errors,[],"no page errors");checks++;
 await browser.close();context=null;
 console.log(JSON.stringify({checks,screenshots:saved},null,1));
}finally{
 if(context)await context.browser()?.close().catch(()=>{});
 if(!process.env.MEDICURIA_KEEP_TEMP)await rm(temporary,{recursive:true,force:true}).catch(()=>{});
}
