#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. The activity log in a signed-in browser: the director, the administrator of the hospital and IT see the whole hospital, a pharmacy
// head only the pharmacy, a nurse is refused; English and French, desktop and phone width; the printed list on the letterhead.
// NOT PROVEN is reported (not PASS) where the stack holds no line, or no department for the head, to judge by.
// Navigation and layout evidence only. No clinical, security, legal or production acceptance is implied.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT, MEDICURIA_SYNTHETIC_OIDC_PORT, E2E_OUT
"use strict";
const fs=require("node:fs"),path=require("node:path");
const {personaSignIn}=require("./helpers/persona-sign-in.cjs");
const {setShellLanguage}=require("./helpers/shell-lang.cjs");
const {WEB_ORIGIN:WEB,WEB_PORT}=require("./helpers/e2e-env.cjs");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const OUT=process.env.E2E_OUT||path.resolve(__dirname,"..","e2e-activity-log-results"),OIDC=process.env.MEDICURIA_SYNTHETIC_OIDC_PORT||"13444";
class Blocked extends Error{}
const results=[];
const note=(what,result,why="")=>{results.push({what,result,why});console.log(result.padEnd(10),what,why);};
const check=(what,ok,why="")=>note(what,ok?"PASS":"FAILED",ok?"":why);
const LOG="/workforce/activity-log",FOREIGN=/Laborator|Imaging|Billing|Finance|Maternity|Theatre/i;
async function as(browser,who,work){
 const ctx=await browser.newContext({ignoreHTTPSErrors:true,locale:"en-CA",viewport:{width:1280,height:900}}),page=await ctx.newPage();
 // The print dialog is replaced before the page's own scripts run: the platform keeps the browser's print function from its first moment.
 await ctx.addInitScript(()=>{window.print=()=>{const top=window.top;top.sentToPrint=document.documentElement.outerHTML;top.document.documentElement.dataset.printed="1";};});
 try{await personaSignIn(page,WEB,who,Blocked);await setShellLanguage(page,"en");await work(page);}
 catch(e){await page.screenshot({path:path.join(OUT,who+"-failed.png")}).catch(()=>{});note(who,"FAILED",String(e).split("\n")[0].slice(0,220));}
 finally{await ctx.close().catch(()=>{});}
}
/** The pharmacist is made head of the pharmacy through the app, as HR and the director do it. The relay takes the departments to the log every five minutes. */
async function headOfPharmacy(){
 process.env.DEMO_WEB_ORIGIN=WEB;
 try{const {makeHead}=await import("./helpers/head-of-department.mjs");const code=await makeHead("jobpharmacist2","SYNK-041");check("the pharmacist is named head of the pharmacy",true);return code;}
 catch(e){note("the pharmacist is named head of the pharmacy","FAILED",String(e.message??e).slice(0,220));return "";}
}
/** The page has answered: a sentence about what the reader sees, or a refusal. */
async function openLog(page){
 await page.goto(WEB+LOG,{waitUntil:"domcontentloaded"});
 await page.locator('[data-activity-scope],[data-activity-log] [data-kind="denied"]').first().waitFor({timeout:45000});
 const scope=page.locator("[data-activity-scope]");
 return await scope.count()?scope.first().getAttribute("data-activity-scope"):"refused";
}
const inMenu=async page=>{await page.locator("[data-shell-profile] summary").click();const n=await page.locator("[data-shell-activity-log]").count();await page.keyboard.press("Escape");return n>0;};
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:[`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC}`,"--no-sandbox"]});
 const pharmacy=await headOfPharmacy(),named=Date.now();
 for(const who of ["hospitaldirector","orgeditor","itadmin"])await as(browser,who,async page=>{
  check(who+" sees the whole hospital",await openLog(page)==="hospital","another answer");
  check(who+" has the entry in the name menu",await inMenu(page),"no entry");
  const rows=page.locator("[data-activity-rows] tbody tr"),empty=page.locator('[data-activity-log] [data-kind="empty"]');
  // This reader signed in a moment ago, so the log must hold a sign-in once the relay has brought it: the page is opened again until it does, two minutes at most.
  for(const until=Date.now()+120000;;await openLog(page)){
   await page.locator('[data-activity-view="signin"]').click();await rows.first().or(empty.first()).waitFor({timeout:30000});
   if(await rows.count()||Date.now()>until)break;
   await new Promise(r=>setTimeout(r,5000));
  }
  if(await rows.count()){
   check(who+" sees sign-ins in words",!/[A-Z]{3,}_[A-Z]/.test(await page.locator("[data-activity-rows]").innerText()),"a code is shown");
   await rows.first().getByRole("button").click();await page.locator("dialog[open]").waitFor({timeout:10000});
   await page.screenshot({path:path.join(OUT,who+"-detail.png")});await page.keyboard.press("Escape");
  }else check(who+" sees sign-ins in words",false,"the log holds no sign-in two minutes after this one");
  await page.screenshot({path:path.join(OUT,who+"-en.png"),fullPage:true});
  await page.locator('[role="tab"][data-tab-key="health"]').click();
  await page.locator('[data-activity-health],#activity-panel-health [data-kind]:not([data-kind="loading"])').first().waitFor({timeout:30000});
  check(who+" reads the technical health",await page.locator('#activity-panel-health [data-kind="unavailable"],#activity-panel-health [data-kind="denied"]').count()===0,"not read");
  if(who!=="hospitaldirector")return;
  await openLog(page);await setShellLanguage(page,"fr");
  await page.getByRole("heading",{level:1,name:"Journal d’activité"}).waitFor({timeout:20000});check("French",true);
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(OUT,"phone-fr.png"),fullPage:true});
  check("phone width without sideways scrolling",await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"the page is wider than the phone");
  await page.setViewportSize({width:1280,height:900});await setShellLanguage(page,"en");
  await page.locator("[data-activity-print]").click();
  await page.locator('[data-print-list="activity-log"][data-state="ready"]').waitFor({timeout:60000});
  const button=page.locator("button.pl-main");
  if(await button.isDisabled()){note("print","NOT PROVEN","nothing to print");return;}
  await button.click();await page.locator("[data-print-now]:not([disabled])").click({timeout:30000});await page.locator("html[data-printed]").waitFor({state:"attached",timeout:20000});
  check("print with a reference",/LOG-\d{8}-\d{4}-\d{2}/.test(await page.evaluate(()=>window.sentToPrint)),"no reference");
  const file=await page.context().newPage();await file.setContent(await page.evaluate(()=>window.sentToPrint),{waitUntil:"load"});
  await file.pdf({path:path.join(OUT,"activity-log.pdf"),preferCSSPageSize:true,printBackground:true});
 });
 await as(browser,"jobpharmacist2",async page=>{
  let scope=await openLog(page);
  while(pharmacy&&scope!=="department"&&Date.now()<named+420000){await new Promise(r=>setTimeout(r,15000));scope=await openLog(page);}
  await page.screenshot({path:path.join(OUT,"pharmacy-head.png"),fullPage:true});
  check("a pharmacy head never sees the whole hospital",["department","none","stale"].includes(scope),scope);
  check("a pharmacy head has no technical health",await page.locator('[data-tab-key="health"]').count()===0,"the tab is offered");
  if(scope!=="department"){note("a pharmacy head sees only the pharmacy",pharmacy?"FAILED":"NOT PROVEN","the page says: "+await page.locator("[data-activity-scope]").innerText());return;}
  const rows=page.locator("[data-activity-rows] tbody tr");
  if(!await rows.count())note("a pharmacy head sees only the pharmacy","NOT PROVEN","no line yet");
  else check("a pharmacy head sees only the pharmacy",!(await rows.locator("td:nth-child(2)").allInnerTexts()).some(x=>FOREIGN.test(x)),"a line of another department");
 });
 await as(browser,"wardnurse",async page=>{
  check("a nurse is refused",await openLog(page)==="refused","the page opened");
  check("a nurse has no entry in the name menu",!await inMenu(page),"the entry is offered");
  const status=await page.evaluate(async()=>(await fetch("/api/audit/proxy/activity?limit=1",{credentials:"same-origin"})).status);
  check("the service refuses a nurse",status===403,"answered "+status);
 });
 fs.writeFileSync(path.join(OUT,"summary.json"),JSON.stringify(results,null,1));
 const n=k=>results.filter(r=>r.result===k).length;console.log(`\nSUMMARY PASS ${n("PASS")} NOT PROVEN ${n("NOT PROVEN")} FAILED ${n("FAILED")}`);
 await browser.close();process.exit(n("FAILED")||!n("PASS")?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
