#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. Opens every page of the hospital director's workspace (drawing 12) at 1440 and 390 wide in English, and three of them in French.
// Keeps a full-page picture of each. FAILED: text or a control on the border of its card, something wider than the page, a heading mark, tile, tab or
// button without its icon, a raw internal number in the address or the text, an error or "not connected" sentence, a read the server refused or lost.
// Staff page: two department tabs are pressed; the people listed must be exactly those the HR service gives for that department, and the count must match.
// NOT PROVEN is reported (it is not PASS) where the stack holds no row to open.
// Navigation and layout evidence only. No clinical, security, legal or production acceptance is implied.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT, MEDICURIA_SYNTHETIC_OIDC_PORT, E2E_OUT, DIRECTOR_PERSONA
"use strict";
const fs=require("node:fs"),path=require("node:path");
const {personaSignIn}=require("./helpers/persona-sign-in.cjs");
const {setShellLanguage}=require("./helpers/shell-lang.cjs");
const {WEB_ORIGIN:WEB,WEB_PORT}=require("./helpers/e2e-env.cjs");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const OUT=process.env.E2E_OUT||path.resolve(__dirname,"..","e2e-director-pages-results"),OIDC=process.env.MEDICURIA_SYNTHETIC_OIDC_PORT||"13444";
// The job account a real director signs in with (the sum of its roles), not the narrower single role "hospitaldirector".
const WHO=process.env.DIRECTOR_PERSONA||"jobhospitaldirector";
const VIEWS=["home","approvals","money","activity","departments","staff","supplies","quality","followup","announce","delegation","reports","settings","account","notices","help"];
const FRENCH=["home","staff","quality"],DETAILS=["approvals","money","departments","supplies","quality","reports","account"];
const address=v=>WEB+"/workforce/analytics/director"+(v==="home"?"":"?view="+v);
const LONG=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
class Blocked extends Error{}
const results=[];
const note=(what,result,why="")=>{results.push({what,result,why});console.log(result.padEnd(10),what,why);};
const pause=ms=>new Promise(r=>setTimeout(r,ms));

/** Every /api/ read of the page: how many still run, and which failed. */
function listen(page){
 const s={open:new Set(),failed:[],last:Date.now()};
 const api=r=>new URL(r.url()).pathname.startsWith("/api/"),end=r=>{if(s.open.delete(r))s.last=Date.now();};
 page.on("request",r=>{if(api(r)){s.open.add(r);s.last=Date.now();}});
 page.on("requestfinished",end);
 // A read cancelled because the page was left is no failure; the browser names it ERR_ABORTED.
 page.on("requestfailed",r=>{end(r);if(api(r)&&!/ERR_ABORTED/.test(r.failure()?.errorText||""))s.failed.push("lost "+new URL(r.url()).pathname);});
 page.on("response",r=>{if(api(r.request())&&r.status()>=400)s.failed.push(r.status()+" "+new URL(r.url()).pathname);});
 return s;
}
/** Until no read has been running for half a second; at most 15 seconds, since the shell also polls. */
async function settle(s){const stop=Date.now()+15000;while(Date.now()<stop&&(s.open.size||Date.now()-s.last<500))await pause(100);await pause(200);}

/** Everything that can be judged from the page as drawn by the browser. Runs in the page. */
function measure(){
 const root=document.querySelector("[data-director-workspace]"),bad={border:[],wide:[],icon:[]};
 const seen=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>1&&r.height>1&&c.visibility!=="hidden"&&c.display!=="none";};
 const say=e=>(e.textContent||e.getAttribute("aria-label")||e.tagName).trim().replace(/\s+/g," ").slice(0,50);
 const scrolls=e=>/(auto|scroll|hidden|clip)/.test(getComputedStyle(e).overflowX);
 const held=(e,top)=>{for(let p=e.parentElement;p&&p!==top;p=p.parentElement)if(scrolls(p))return true;return false;};
 // 1. Cards: every written word and every control keeps a distance from a visible border.
 for(const card of root.querySelectorAll(".cx-card,.cx-kpi,section,[class*=card]")){
  if(!seen(card))continue;
  const c=getComputedStyle(card),b=card.getBoundingClientRect(),has=s=>parseFloat(c["border"+s+"Width"])>0&&c["border"+s+"Style"]!=="none";
  if(!(has("Left")&&has("Top")))continue;
  const hit=(r,e)=>{
   if(r.width<2||r.height<2||e.closest(".visually-hidden")||(e.closest("[class*=card],.cx-kpi,section")!==card))return;
   const side=r.left-b.left<4?"left":r.top-b.top<4?"top":!held(e,card)&&b.right-r.right<4?"right":b.bottom-r.bottom<4&&!held(e,card)?"bottom":"";
   if(side)bad.border.push(side+": "+say(e));
  };
  const words=document.createTreeWalker(card,NodeFilter.SHOW_TEXT);
  while(words.nextNode()){const n=words.currentNode,e=n.parentElement;if(!n.data.trim()||!seen(e)||getComputedStyle(e).position==="absolute")continue;const g=document.createRange();g.selectNodeContents(n);hit(g.getBoundingClientRect(),e);}
  for(const e of card.querySelectorAll("button,input,select,a[class]"))if(seen(e))hit(e.getBoundingClientRect(),e);
 }
 // 2. Nothing wider than the page, unless it lies in a box that scrolls by itself.
 const width=document.documentElement.clientWidth;
 if(document.documentElement.scrollWidth>width+1)bad.wide.push("the page scrolls sideways: "+document.documentElement.scrollWidth+" of "+width);
 for(const e of root.querySelectorAll("*"))if(seen(e)&&e.getBoundingClientRect().right>width+1&&!held(e,document.body)&&!e.closest(".visually-hidden"))bad.wide.push(say(e));
 // 3. Icons where the drawing has them: the mark beside the page title, each tile, tab and button. Filter chips and links inside a sentence have none there.
 for(const e of root.querySelectorAll(".cx-mark,.cx-kpi,[role=tab],button.b,a.b,.button-primary,.button-secondary,.su-nav button"))if(seen(e)&&!e.querySelector("svg,i[class*=ti-]"))bad.icon.push(say(e));
 if(!root.querySelector(".cx-mark svg")&&root.dataset.view!=="home")bad.icon.push("no mark beside the page title");
 for(const k of Object.keys(bad))bad[k]=[...new Set(bad[k])].slice(0,6);
 return {bad,text:root.innerText};
}
const WRONG=/not connected|non relié|could not be read|(?:n’a|n’ont) pas pu être lu|did not answer|n’a pas répondu|cannot read the|ne peut pas lire|not read(?: just now)?:|non lus? (?:pour l’instant )?:|something went wrong|une erreur/i;
async function judge(page,s,name){
 const why=[];
 const {bad,text}=await page.evaluate(measure);
 if(bad.border.length)why.push("touches the border of its card: "+bad.border.join(" | "));
 if(bad.wide.length)why.push("wider than the page: "+bad.wide.join(" | "));
 if(bad.icon.length)why.push("no icon: "+bad.icon.join(" | "));
 if(LONG.test(decodeURIComponent(page.url())))why.push("long number in the address");
 if(LONG.test(text))why.push("long number in the text: "+text.match(LONG)[0].slice(0,13)+"...");
 // The first eight characters of an internal number, shown in place of a name.
 const piece=text.match(/(?<![\w-])(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{8}(?![\w-])/);
 if(piece)why.push("piece of an internal number in the text: "+piece[0]);
 const wrong=text.split("\n").find(l=>WRONG.test(l));
 if(wrong)why.push("the page says: "+wrong.trim().slice(0,140));
 if(s.failed.length)why.push("failed read: "+[...new Set(s.failed)].slice(0,8).join(", "));
 note(name,why.length?"FAILED":"PASS",why.join("; "));
}
async function open(page,s,view,name){
 s.failed.length=0;
 try{
  await page.goto(address(view),{waitUntil:"domcontentloaded"});
  await page.locator(`[data-director-workspace][data-view="${view}"]`).waitFor({timeout:30000});
  await settle(s);
  await page.screenshot({path:path.join(OUT,name+".png"),fullPage:true});
  await judge(page,s,name);return true;
 }catch(e){await page.screenshot({path:path.join(OUT,name+"-failed.png")}).catch(()=>{});note(name,"FAILED",String(e).split("\n")[0].slice(0,200));return false;}
}
/** The first record of a list is opened the way a person does it: the address and the title may not show an internal number either. */
async function detail(page,s,view){
 const name=view+"-detail-1440-en";
 try{
  await page.goto(address(view),{waitUntil:"domcontentloaded"});
  await page.locator(`[data-director-workspace][data-view="${view}"]`).waitFor({timeout:30000});await settle(s);
  const b=page.locator("[data-director-workspace] table tbody").getByRole("button",{name:/^(Review|Open)$/}).first();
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
   for(const r of rows){const i=left.findIndex(n=>r.includes(n)||r.includes(n.split(" ").reverse().join(" ")));if(i<0)foreign.push(r.slice(0,40));else left.splice(i,1);}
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
 fs.mkdirSync(OUT,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:[`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC}`,"--no-sandbox"]});
 const ctx=await browser.newContext({ignoreHTTPSErrors:true,locale:"en-CA",viewport:{width:1440,height:900}}),page=await ctx.newPage();
 const s=listen(page);
 try{
  await personaSignIn(page,WEB,WHO,Blocked);await setShellLanguage(page,"en");
  for(const v of VIEWS)await open(page,s,v,v+"-1440-en");
  await staffTabs(page,s);
  for(const v of DETAILS)await detail(page,s,v);
  await page.setViewportSize({width:390,height:844});
  for(const v of VIEWS)await open(page,s,v,v+"-390-en");
  await page.setViewportSize({width:1440,height:900});
  await page.goto(address("home"),{waitUntil:"domcontentloaded"});await setShellLanguage(page,"fr");
  for(const v of FRENCH){
   if(!await open(page,s,v,v+"-1440-fr"))continue;
   const lang=await page.locator("[data-director-workspace]").getAttribute("lang");
   note(v+" is in French",lang==="fr"?"PASS":"FAILED",lang==="fr"?"":"the page says "+lang);
  }
 }catch(e){await page.screenshot({path:path.join(OUT,"stopped.png")}).catch(()=>{});note(WHO,"FAILED",String(e).split("\n")[0].slice(0,220));}
 const n=k=>results.filter(r=>r.result===k).length;
 const text=results.map(r=>[r.result.padEnd(10),r.what,r.why].join(" ").trimEnd()).join("\n")+`\n\nSUMMARY PASS ${n("PASS")} NOT PROVEN ${n("NOT PROVEN")} FAILED ${n("FAILED")} of ${results.length}\n`;
 fs.writeFileSync(path.join(OUT,"summary.txt"),text);fs.writeFileSync(path.join(OUT,"summary.json"),JSON.stringify(results,null,1));console.log("\n"+text);
 await browser.close();process.exit(n("FAILED")||!results.length?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
