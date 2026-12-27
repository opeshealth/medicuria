#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. Opens every page of the hospital director's workspace (drawing 12) at 1440 and 390 wide in English, and three of them in French.
// Keeps a full-page picture of each. FAILED: text or a control on the border of its card, something wider than the page, a heading mark, tile, tab or
// button without its icon, a raw internal number in the address or the text, an error or "not connected" sentence, a read the server refused or lost.
// Staff page: two department tabs are pressed; the people listed must be exactly those the HR service gives for that department, and the count must match.
// NOT PROVEN is reported (it is not PASS) where the stack holds no row to open.
// Navigation and layout evidence only. No clinical, security, legal or production acceptance is implied.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT, MEDICURIA_SYNTHETIC_OIDC_PORT, E2E_OUT, DIRECTOR_PERSONA
"use strict";
const path=require("node:path");
const {personaSignIn}=require("./helpers/persona-sign-in.cjs");
const {setShellLanguage}=require("./helpers/shell-lang.cjs");
const {WEB_ORIGIN:WEB}=require("./helpers/e2e-env.cjs");
const {pause,launch,listen,settle,reasons,report}=require("./helpers/page-evidence.cjs");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const OUT=process.env.E2E_OUT||path.resolve(__dirname,"..","e2e-director-pages-results");
// The job account a real director signs in with (the sum of its roles), not the narrower single role "hospitaldirector".
const WHO=process.env.DIRECTOR_PERSONA||"jobhospitaldirector";
const VIEWS=["home","approvals","money","activity","departments","staff","supplies","quality","followup","announce","delegation","reports","settings","account","notices","help"];
const FRENCH=["home","staff","quality"],DETAILS=["approvals","money","departments","supplies","quality","reports","account"];
const address=v=>WEB+"/workforce/analytics/director"+(v==="home"?"":"?view="+v);
class Blocked extends Error{}
const {results,note,count,write}=report(OUT,["PASS","NOT PROVEN","FAILED"]);
// The mark beside the page title, each tile, tab and button must have its icon here.
const JUDGED={root:"[data-director-workspace]",iconed:".cx-mark,.cx-kpi,[role=tab],button.b,a.b,.button-primary,.button-secondary,.su-nav button",mark:true};
// The director's settings are the hospital's control panel: the address leads there, and that page has its own title. On a phone its menu is a drop-down.
const PANEL={root:"main",iconed:".button-primary,.button-secondary"};
async function judge(page,s,name,part=JUDGED){const {why}=await reasons(page,s,part);note(name,why.length?"FAILED":"PASS",why.join("; "));}
async function open(page,s,view,name){
 s.failed.length=0;
 try{
  await page.goto(address(view),{waitUntil:"domcontentloaded"});
  if(view==="settings"){await page.waitForURL(/\/facility\/facility-hierarchy\?.*view=settings/,{timeout:30000});await page.locator('main button[aria-current="page"]:visible, main select:has(option[value="approvals"]):visible').first().waitFor({timeout:30000});}
  else await page.locator(`[data-director-workspace][data-view="${view}"]`).waitFor({timeout:30000});
  await settle(s);
  await page.screenshot({path:path.join(OUT,name+".png"),fullPage:true});
  await judge(page,s,name,view==="settings"?PANEL:JUDGED);return true;
 }catch(e){await page.screenshot({path:path.join(OUT,name+"-failed.png")}).catch(()=>{});note(name,"FAILED",String(e).split("\n")[0].slice(0,200));return false;}
}
/** The first record of a list is opened the way a person does it: the address and the title may not show an internal number either. */
async function detail(page,s,view){
 const name=view+"-detail-1440-en";
 try{
  await page.goto(address(view),{waitUntil:"domcontentloaded"});
  await page.locator(`[data-director-workspace][data-view="${view}"]`).waitFor({timeout:30000});await settle(s);
  // On Approvals the first card lists rosters; their "Open" shows the roster as a paper on the same page, so the requests are found by "Review".
  const b=page.locator("[data-director-workspace] table tbody").getByRole("button",{name:view==="approvals"?/^Review$/:/^(Review|Open)$/}).first();
  if(!await b.count()){note(name,"NOT PROVEN","the stack holds no row to open");return;}
  s.failed.length=0;const before=page.url();await b.click();
  for(let i=0;i<50&&page.url()===before;i++)await pause(100);
  if(page.url()===before){note(name,"FAILED","the row did not open a page of its own");return;}
  await settle(s);
  await page.screenshot({path:path.join(OUT,name+".png"),fullPage:true});await judge(page,s,name);
 }catch(e){note(name,"FAILED",String(e).split("\n")[0].slice(0,200));}
}
const read=(page,url)=>page.evaluate(async u=>{const r=await fetch(u,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin"});return {status:r.status,body:r.ok?await r.json():null};},url);
const plain=x=>x.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
/** The two department tabs. The service is asked first, so that the list on the page is compared with something the page did not make. */
async function staffTabs(page,s){
 const what="staff: a department tab lists only its own people";
 try{
  await page.goto(address("staff"),{waitUntil:"domcontentloaded"});
  await page.locator('[data-director-workspace][data-view="staff"]').waitFor({timeout:30000});await settle(s);
  const heads=await read(page,"/api/hr/proxy/departments/heads");
  if(heads.status!==200){note(what,"FAILED","the departments were refused: "+heads.status);return;}
  const known=[];
  for(const d of heads.body.items){const r=await read(page,`/api/hr/proxy/departments/${d.id}/staff`);if(r.status===200)known.push({name:d.name,people:r.body.items.map(x=>plain(x.givenName+" "+x.familyName))});}
  const tabs=page.locator('[data-director-workspace] [role="tab"]'),labels=await tabs.allInnerTexts();
  if(!labels.length){note(what,"FAILED","there are no department tabs");return;}
  // Side by side, not one under the other: neighbours share a line.
  const boxes=await tabs.evaluateAll(a=>a.slice(0,2).map(e=>{const r=e.getBoundingClientRect();return {top:r.top,left:r.left};}));
  if(boxes.length===2)note("staff: the tabs lie side by side",Math.abs(boxes[0].top-boxes[1].top)<4&&boxes[1].left>boxes[0].left?"PASS":"FAILED");
  const at=d=>labels.findIndex(l=>{const n=plain(d.name),x=plain(l);return x===n||x.startsWith(n)&&!/[a-z]/.test(x.slice(n.length));});
  const pick=known.filter(d=>d.people.length&&at(d)>=0).sort((a,b)=>b.people.length-a.people.length).slice(0,2);
  if(pick.length<2){note(what,known.filter(d=>d.people.length).length<2?"NOT PROVEN":"FAILED",`only ${pick.length} department(s) with people have a tab`);return;}
  for(const d of pick){
   const tab=tabs.nth(at(d));await tab.click();await settle(s);
   const name=`staff: tab "${d.name}"`,why=[];
   if(await tab.getAttribute("aria-selected")!=="true")why.push("the tab is not marked as chosen");
   const panelId=await tab.getAttribute("aria-controls"),panel=panelId?page.locator(`[id="${panelId}"]`):page.locator('[data-director-workspace] [role="tabpanel"]').first();
   if(!await panel.count()){note(name,"FAILED","the tab opens no panel (aria-controls or role=tabpanel)");continue;}
   const rows=[];
   for(let turn=0;turn<40;turn++){
    rows.push(...(await panel.locator("table tbody tr").allInnerTexts()).map(plain));
    const next=panel.getByRole("button",{name:"Next",exact:true});
    if(!await next.count()||await next.isDisabled())break;
    await next.click();await settle(s);
   }
   const left=[...d.people],foreign=[];
   // The longest name that fits: "Staff Nurse" is also the beginning of "Staff Nurse Colleague", who is another person.
   const fits=(r,n)=>r.includes(n)||r.includes(n.split(" ").reverse().join(" "));
   for(const r of rows){const i=left.reduce((best,n,k)=>fits(r,n)&&(best<0||n.length>left[best].length)?k:best,-1);if(i<0)foreign.push(r.slice(0,40));else left.splice(i,1);}
   if(foreign.length)why.push(`${foreign.length} line(s) of nobody in this department: `+foreign.slice(0,3).join(" | "));
   if(left.length)why.push(`${left.length} of its people missing: `+left.slice(0,3).join(", "));
   const said=(labels[at(d)].match(/(\d+)\s*$/)||[])[1];
   if(said===undefined)why.push("the tab shows no count");else if(Number(said)!==rows.length)why.push(`the tab says ${said}, ${rows.length} are listed`);
   await page.screenshot({path:path.join(OUT,"staff-tab-"+plain(d.name).replace(/[^a-z0-9]+/g,"-")+".png"),fullPage:true});
   note(name,why.length?"FAILED":"PASS",why.join("; "));
  }
 }catch(e){note(what,"FAILED",String(e).split("\n")[0].slice(0,200));}
}
(async()=>{
 const browser=await launch(chromium);
 let page,s;
 // Every part signs in afresh. A sign-in that is not renewed ends after fifteen minutes while nobody touches the page,
 // so one sign-in for all pages would judge the end of the sign-in instead of the pages.
 const signIn=async viewport=>{
  await page?.context().close();
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,locale:"en-CA",viewport});
  page=await ctx.newPage();s=listen(page);
  await personaSignIn(page,WEB,WHO,Blocked);await setShellLanguage(page,"en");
 };
 try{
  await signIn({width:1440,height:900});
  for(const v of VIEWS)await open(page,s,v,v+"-1440-en");
  await staffTabs(page,s);
  for(const v of DETAILS)await detail(page,s,v);
  await signIn({width:390,height:844});
  for(const v of VIEWS)await open(page,s,v,v+"-390-en");
  await signIn({width:1440,height:900});
  await page.goto(address("home"),{waitUntil:"domcontentloaded"});await setShellLanguage(page,"fr");
  for(const v of FRENCH){
   if(!await open(page,s,v,v+"-1440-fr"))continue;
   const lang=await page.locator("[data-director-workspace]").getAttribute("lang");
   note(v+" is in French",lang==="fr"?"PASS":"FAILED",lang==="fr"?"":"the page says "+lang);
  }
 }catch(e){await page?.screenshot({path:path.join(OUT,"stopped.png")}).catch(()=>{});note(WHO,"FAILED",String(e).split("\n")[0].slice(0,220));}
 console.log("\n"+write());
 await browser.close();process.exit(count("FAILED")||!results.length?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
