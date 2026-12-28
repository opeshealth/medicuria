#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. Opens every printable list (/workforce/print-lists) as the people who use them, presses Print and keeps the paper as PDF.
// PASS: the list was read and its paper has the letterhead, the reference and the QR code. EMPTY: read, but the stack holds no line of it.
// REFUSED: no person tried may see it, or its module is off. FAILED: anything else. Exit 1 when a list FAILED or no person was offered it.
// Navigation and layout evidence only. No clinical, security, legal or production acceptance is implied.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT, MEDICURIA_SYNTHETIC_OIDC_PORT, E2E_OUT, PRINT_PERSONAS
"use strict";
const fs=require("node:fs"),path=require("node:path");
const {personaSignIn}=require("./helpers/persona-sign-in.cjs");
const {setShellLanguage}=require("./helpers/shell-lang.cjs");
const {WEB_ORIGIN:WEB,WEB_PORT}=require("./helpers/e2e-env.cjs");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const OUT=process.env.E2E_OUT||path.resolve(__dirname,"..","e2e-print-lists-results"),OIDC=process.env.MEDICURIA_SYNTHETIC_OIDC_PORT||"13444";
const PEOPLE=(process.env.PRINT_PERSONAS||"hospitaldirector,itadmin,pharmacist,storekeeper,procurement,labtech,labverifier,imagingtech,imagingconfigmaker,bloodbanktech,theatrenurse,theatrebooker,sterilisationtech,cashier,billingsupervisor,billingconfigmaker,claimsofficer,insuranceclerk,hrofficer,hrmanager,rosterplanner,wardmanager,wardnurse,registrar,scheduler,orgeditor,assetmanager,contentauthor,clinician").split(",");
class Blocked extends Error{}
const RANK={PASS:3,EMPTY:2,FAILED:1,REFUSED:0},best=new Map(),notes=[];
const keep=r=>{const old=best.get(r.id);if(!old||RANK[r.result]>RANK[old.result])best.set(r.id,r);};
/** One list: read, print, keep the paper. */
async function one(page,who,id,lang){
 const refused=[],hear=r=>{const u=new URL(r.url());if(u.pathname.startsWith("/api/")&&r.status()>=400)refused.push(r.status()+" "+u.pathname);};
 page.on("response",hear);
 try{
  await page.goto(WEB+"/workforce/print-lists/"+id,{waitUntil:"domcontentloaded"});
  const box=page.locator("[data-print-list]");
  // Locators only: the site's content security policy refuses scripts made from text (page.waitForFunction).
  await page.locator('[data-print-list]:not([data-state="reading"])').waitFor({timeout:45000});
  const state=await box.getAttribute("data-state");
  if(state!=="ready")return {id,who,lang,result:state==="forbidden"||state==="off"?"REFUSED":"FAILED",why:state,refused};
  const lines=await page.locator(".pl-table tbody tr").count();
  // Print opens the one preview; its own Print sends the sheets of its frame. The print dialog is replaced (person, below) and keeps what was sent.
  await page.locator("button.pl-main").click();await page.locator("[data-print-now]:not([disabled])").waitFor({timeout:30000});
  const sheets=page.frameLocator("dialog iframe").locator(".mp-root");
  const wide=await sheets.evaluate(r=>[...r.querySelectorAll(".mp-page")].some(p=>{const edge=p.getBoundingClientRect().right+1;return [...p.querySelectorAll("table")].some(t=>t.getBoundingClientRect().right>edge);}));
  await page.locator("[data-print-now]").click();
  await page.locator("html[data-printed]").waitFor({state:"attached",timeout:20000});
  // A paper that was not recorded still holds the word "Copy" with a dash, and its code box is empty: only a number and a drawn QR count.
  const paper=await page.evaluate(()=>{const p=new DOMParser().parseFromString(window.sentToPrint||"","text/html").querySelector(".mp-root");return {seal:!!p?.querySelector("img"),inFrench:/Scannez/i.test(p?.textContent||""),copy:(n=>n.length>0&&n.every(x=>/^[1-9]\d*$/.test(x.textContent.trim())))([...(p?.querySelectorAll("[data-release-copy]")||[])]),ref:/[A-Z]{2,6}-\d{8}-\d{4}-\d{2}/.test(p?.textContent||""),qr:!!p?.querySelector('.mc-lh-qr[data-verification-code] img[src^="data:image/"]')};});
  const file=await page.context().newPage();
  try{await file.setContent(await page.evaluate(()=>window.sentToPrint),{waitUntil:"load"});await file.pdf({path:path.join(OUT,id+(lang==="fr"?".fr":"")+".pdf"),preferCSSPageSize:true,printBackground:true});}finally{await file.close();}
  const why=[paper.inFrench!==(lang==="fr")&&"the paper is not in the language chosen",!paper.ref&&"no reference",!paper.qr&&"no QR",!paper.copy&&"no copy number: the print was not recorded",wide&&"table wider than the paper"].filter(Boolean).join(", ");
  return {id,who,lang,result:why?"FAILED":lines?"PASS":"EMPTY",why,lines,refused};
 }catch(e){await page.screenshot({path:path.join(OUT,id+"-failed.png")}).catch(()=>{});return {id,who,lang,result:"FAILED",why:String(e).split("\n")[0].slice(0,200),refused};}
 finally{page.off("response",hear);}
}
/** A person prints what nobody before them could print: the first good paper of each list is enough. */
async function person(browser,who,lang,only){
 const ctx=await browser.newContext({ignoreHTTPSErrors:true,locale:lang==="fr"?"fr-FR":"en-CA",viewport:{width:1280,height:900}});
 // The print dialog is replaced before the page's own scripts run: the platform keeps the browser's print function from its first moment, so replacing it
 // later changed nothing and every list waited for a print that was never seen (run of 23 December, 02:12).
 await ctx.addInitScript(()=>{window.print=()=>{const top=window.top;top.sentToPrint=document.documentElement.outerHTML;top.document.documentElement.dataset.printed="1";};});
 const page=await ctx.newPage();
 try{
  await personaSignIn(page,WEB,who,Blocked);
  await page.goto(WEB+"/workforce/print-lists?lang="+lang,{waitUntil:"domcontentloaded"});await setShellLanguage(page,lang);
  await page.locator("[data-print-lists-home] .pl-card").first().waitFor({timeout:45000});
  const ids=await page.locator("[data-print-lists-home] .pl-card").evaluateAll(a=>a.map(x=>x.getAttribute("href").split("/").pop()));
  console.log(who,lang,"is offered",ids.length);
  if(lang==="en")await page.screenshot({path:path.join(OUT,"home-"+who+".png"),fullPage:true});
  for(const id of ids){if(only?!only.includes(id):best.get(id)?.result==="PASS")continue;
   const r=await one(page,who,id,lang);console.log(" ",r.result,id,r.lines??"",r.why||"",r.result==="FAILED"?r.refused.slice(0,3).join("; "):"");if(only)notes.push(r);else keep(r);}
 }catch(e){notes.push({who,lang,result:"NOT SIGNED IN",why:String(e).split("\n")[0].slice(0,200)});console.log(who,"not signed in:",String(e).split("\n")[0].slice(0,200));}
 finally{await ctx.close().catch(()=>{});}
}
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:[`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC}`,"--no-sandbox"]});
 for(const who of PEOPLE)await person(browser,who,"en");
 // The papers with the longest French words, once more in French.
 for(const [who,ids] of [["labtech",["lab-ranges"]],["pharmacist",["pharmacy-medicines"]],["hrofficer",["employee-list","duty-roster"]],["cashier",["billing-prices"]]])await person(browser,who,"fr",ids);
 const all=[...best.values()].sort((a,b)=>a.id.localeCompare(b.id)),count=k=>all.filter(x=>x.result===k).length;
 const text=all.map(x=>[x.result.padEnd(8),x.id.padEnd(30),String(x.lines??"-").padStart(5),x.who,x.why||""].join(" ")).join("\n")+`\n\nSUMMARY PASS ${count("PASS")} EMPTY ${count("EMPTY")} REFUSED ${count("REFUSED")} FAILED ${count("FAILED")} of ${all.length}\n`;
 fs.writeFileSync(path.join(OUT,"summary.txt"),text);fs.writeFileSync(path.join(OUT,"summary.json"),JSON.stringify({all,notes},null,1));console.log("\n"+text);
 await browser.close();process.exit(count("FAILED")||!all.length||notes.some(n=>n.result==="FAILED")?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
