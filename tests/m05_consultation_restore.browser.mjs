// Runs the actual consultation workspace (chart) in Chromium with synthetic transport replies and the real style sheets.
// English at 1280px and French at 375px. Opened with no patient in hand (a reload, or from the menu) the chart asks the server for the
// clinician's own consultations in progress: one opens directly on its patient and visit, several are listed with one "Resume consultation"
// each, none leaves the patient picker, an unreadable answer is said and can be tried again. "Sign and finish" is there after a reload,
// and a lost reply to it is repeated with the same command id (once automatically, then by "Try again").
// Nothing is kept in the address or in browser storage. The synthetic transport answers a repeated command id as the contract says.
// Not wired into a workflow yet. Run: PLAYWRIGHT_CORE_PATH and CHROME_PATH name the driver and the browser; WEB_HARNESS_NODE_MODULES
// (one or more folders) names where next, react, react-dom and lucide-react are installed when that is not ./node_modules.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {roleHomes} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const {webpack}=require("next/dist/compiled/webpack/webpack");
const temp=await mkdtemp(path.join(tmpdir(),"consultation-restore-"));
const ME="0a0a0a0a-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P1="22222222-2222-4222-8222-222222222222",V1="44444444-4444-4444-8444-444444444444",T1="11111111-1111-4111-8111-111111111111";
const P2="2b2b2b2b-2222-4222-8222-22222222bbbb",V2="4b4b4b4b-4444-4444-8444-44444444bbbb",T2="1b1b1b1b-1111-4111-8111-11111111bbbb";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
let server,browser;
try{
 const web=path.join(root,"apps/web");
 const loader=path.join(temp,"tsx.cjs"),css=path.join(temp,"css.cjs"),link=path.join(temp,"link.cjs"),entry=path.join(temp,"entry.jsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(text){return ts.transpileModule(text,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText}`);
 // The real style sheets, so layout can be measured: a module sheet gets one prefix per file, the global sheet is used as written.
 await writeFile(css,`const path=require("node:path"),fs=require("node:fs");module.exports=function(text){
  const module=/\\.module\\.css$/.test(this.resourcePath),prefix=path.basename(this.resourcePath).replace(/\\W/g,"_")+"__";
  let sheet=text.replace(/\\/\\*[\\s\\S]*?\\*\\//g,"").replace(/@import\\s+"([^"]+)";/g,(_,file)=>fs.readFileSync(path.resolve(path.dirname(this.resourcePath),file),"utf8"));
  // :global(...) is taken out as Next does; left in, the browser drops the whole rule (the drawn card title's wrapping was one of them).
  if(module){const kept=[];sheet=sheet.replace(/:global\\(((?:[^()]|\\([^()]*\\))*)\\)/g,(_,inner)=>"\\u0000"+(kept.push(inner)-1)+"\\u0000")
   .replace(/\\.(-?[A-Za-z_][\\w-]*)/g,"."+prefix+"$1").replace(/\\u0000(\\d+)\\u0000/g,(_,index)=>kept[Number(index)]);}
  return "const s=document.createElement('style');s.textContent="+JSON.stringify(sheet)+";document.head.appendChild(s);export default "+(module?"new Proxy({},{get:(_,name)=>typeof name==='string'?"+JSON.stringify(prefix)+"+name:undefined})":"{}")+";";
 }`);
 await writeFile(link,`const React=require("react");module.exports=function Link({children,onClick,onNavigate,prefetch,href,...props}){
  return React.createElement("a",{...props,href,onClick:event=>{onClick?.(event);if(event.defaultPrevented)return;event.preventDefault();let cancelled=false;onNavigate?.({preventDefault(){cancelled=true;}});if(!cancelled)window.__navigated=href;}},children);};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";
 import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
 import ${JSON.stringify(path.join(web,"app/globals.css"))};
 import {EncounterOverview} from ${JSON.stringify(path.join(web,"components/encounters/EncounterOverview.tsx"))};
 import {CurrentStaff} from ${JSON.stringify(path.join(web,"components/app-shell/CurrentStaff.tsx"))};
 import {InitialShellLanguage} from ${JSON.stringify(path.join(web,"lib/app-shell/lang-sync.ts"))};
 const router={push(href){window.pushed=href;},replace(){},refresh(){},back(){},forward(){},prefetch(){}};
 createRoot(document.getElementById("root")).render(React.createElement(AppRouterContext.Provider,{value:router},React.createElement(InitialShellLanguage.Provider,{value:location.pathname.slice(1)},
  React.createElement(CurrentStaff.Provider,{value:${JSON.stringify(ME)}},React.createElement("main",null,React.createElement(EncounterOverview,{screen:"M05-S01"}))))));`);
 const compiler=webpack({mode:"development",devtool:false,entry,output:{path:temp,filename:"chart.js"},performance:{hints:false},
  plugins:[new webpack.ProvidePlugin({process:require.resolve("next/dist/compiled/process/browser")})],
  module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
  resolve:{extensions:[".tsx",".ts",".mjs",".js",".json"],modules:process.env.WEB_HARNESS_NODE_MODULES?process.env.WEB_HARNESS_NODE_MODULES.split(path.delimiter):[path.join(root,"node_modules")],alias:{"next/link$":link}}});
 await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(()=>{
  if(error||stats?.hasErrors())reject(error||new Error(stats.toString({all:false,errors:true})));else resolve();
 })));
 const script=await readFile(path.join(temp,"chart.js"));
 server=createServer(async(req,res)=>{
  if(req.url==="/chart.js"){res.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8"});res.end(script);return;}
  const font=/^\/fonts\/inter\/([A-Za-z-]+\.woff2)$/.exec(req.url);
  if(font){try{const bytes=await readFile(path.join(web,"public/fonts/inter",font[1]));res.writeHead(200,{"Content-Type":"font/woff2"});res.end(bytes);}catch{res.writeHead(404);res.end();}return;}
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
  res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/chart.js"></script></body></html>');
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 for(const lang of ["en","fr"]){
  const phone=lang==="fr";
  const page=await browser.newPage({viewport:{width:phone?375:1280,height:900}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(6000);
  const ticket=(entryId,patientId,encounterId,room)=>({entryId,patientId,encounterId,triageCaseId:null,pointId:"33333333-3333-4333-8333-333333333333",pointNameEn:"Room "+room,pointNameFr:"Salle "+room,
   source:"REGISTRATION",state:"IN_CONSULTATION",revision:6,queuedAt:"2026-01-01T10:00:00Z",calledAt:"2026-01-01T10:40:00Z",startedAt:"2026-01-01T10:42:00Z",startedBy:ME});
  const first=ticket(T1,P1,V1,"A"),second=ticket(T2,P2,V2,"B");
  // What the server holds: the caller's consultations in progress. `ownStatus` lets one read fail.
  let own=[first],ownStatus=200,queueStatus=200,lose=0;
  const api="/api/clinical/triage/consultation/queue",sent=[],receipts=new Map(),summaries=[],ownReads=[];
  const page200=entries=>({entries,assignedPoints:1,hidden:0,truncated:false});
  // Everything the chart reads besides its own visit is out of this test: answered "not found", which each panel shows as its own state.
  await page.route(url=>url.pathname.startsWith("/api/"),r=>r.fulfill({status:404,json:{status:404,code:"not_found"}}));
  await page.route(url=>url.pathname==="/api/operations/auth/screen-lock",r=>r.fulfill({json:{state:"active",person:ME,tag:"t",expiresIn:900}}));
  await page.route(url=>url.pathname.startsWith("/api/registry/proxy/read/"),r=>{const id=new URL(r.request().url()).pathname.split("/").pop();return r.fulfill({json:{patientId:id,legalName:id===P1?"Synthetic patient one":"Synthetic patient two"}});});
  await page.route(url=>/^\/api\/clinical\/longitudinal\/[^/]+\/[^/]+\/summary$/.test(url.pathname),r=>{
   const [, , , , patientId,encounterId]=new URL(r.request().url()).pathname.split("/");summaries.push(patientId+"/"+encounterId);
   return r.fulfill({json:{resource:"summary",patientId,encounterId,data:{encounterId,revision:3,stage:"ACTIVE",onLeave:false,notes:0,observations:0}}});
  });
  // The "Before you finish" gate (EncounterOverview) reads the visit's lab orders and the open critical results: one test ordered for the
  // visit and no critical result waiting, so Continue is allowed. `critical` lets a step leave one unacknowledged.
  let critical=[];
  await page.route(url=>/^\/api\/lab\/proxy\/patients\/[^/]+\/orders$/.test(url.pathname),r=>{const patientId=new URL(r.request().url()).pathname.split("/")[5];
   return r.fulfill({json:{orders:[{orderId:"55555555-5555-4555-8555-555555555555",patientId,encounterId:patientId===P1?V1:V2}]}});});
  await page.route(url=>url.pathname==="/api/lab/proxy/critical/open",r=>r.fulfill({json:{notifications:critical}}));
  // The gate also reads the imaging requests; a list it cannot read stops the check before the critical results are judged.
  await page.route(url=>/^\/api\/imaging\/proxy\/patients\/[^/]+\/requests$/.test(url.pathname),r=>r.fulfill({json:{items:[]}}));
  await page.route(url=>url.pathname===api,r=>{
   const search=new URL(r.request().url()).search;
   if(search==="?scope=mine-in-consultation"){ownReads.push(ownStatus);return ownStatus===200?r.fulfill({json:page200(own)}):r.fulfill({status:ownStatus,json:{status:ownStatus,code:"consultation_unavailable"}});}
   if(search===""&&queueStatus!==200)return r.fulfill({status:queueStatus,json:{status:queueStatus,code:"consultation_unavailable"}});
   return search===""?r.fulfill({json:page200(own)}):r.fulfill({status:400,json:{status:400,code:"invalid_request"}});
  });
  // The record also READS the hospital's own numbers for the queue (GET home-settings); that is no command and is answered here.
  await page.route(url=>url.pathname===api+"/home-settings",r=>r.fulfill({json:{version:0,oldTicketHours:6,reasonLookbackDays:90,followUpLookbackDays:365}}));
  await page.route(url=>url.pathname.startsWith(api+"/")&&!url.pathname.endsWith("/triage")&&!url.pathname.endsWith("/home-settings"),async r=>{
   const id=new URL(r.request().url()).pathname.split("/").pop(),body=r.request().postDataJSON();sent.push({id,body});
   const known=receipts.get(body.commandId),row=own.find(e=>e.entryId===id);
   let result;
   if(known)result=known.request===JSON.stringify(body)?{status:200,json:{...known.answer,replay:true}}:{status:409,json:{status:409,code:"command_id_reused"}};
   else if(!row||body.expectedRevision!==row.revision)result={status:409,json:{status:409,code:"stale_revision"}};
   else{
    const answer={entryId:id,state:"COMPLETED",revision:row.revision+1,encounterId:row.encounterId,replay:false};
    own=own.filter(e=>e.entryId!==id);receipts.set(body.commandId,{request:JSON.stringify(body),answer});result={status:200,json:answer};
   }
   // A lost reply: the service did the work, the answer never arrives.
   if(lose>0){lose--;await r.abort("failed");return;}
   await r.fulfill({status:result.status,json:result.json});
  });
  await page.context().addCookies([{url:"https://127.0.0.1",name:"__Host-synq_ops_csrf",value:"synthetic-session",secure:true}]);
  const address="http://127.0.0.1:"+server.address().port+"/"+lang;
  const word=(en,fr)=>phone?fr:en;
  // The button of the page; the list "Before you finish" has one of the same name.
  const finish=page.locator("#cvw-finish").getByRole("button",{name:word("Sign and finish","Signer et terminer"),exact:true});
  const choose=page.getByRole("heading",{name:word("Choose a patient","Choisir un patient"),exact:true});
  const inProgress=page.getByRole("heading",{name:word("Open consultations","Consultations ouvertes"),exact:true});
  const gate=page.locator("[data-finish-gates]");
  const confirm=gate.getByRole("button",{name:word("Sign and finish","Signer et terminer"),exact:true});
  // The notes and diagnoses of this visit cannot be read here, so Finish opens the list first. The list is a patient-safety check: it says its counts, then one button finishes.
  const openFinish=async()=>{await finish.click();
   await page.waitForFunction(()=>document.activeElement?.id==="cw-gate-h"); // the focus goes to "Before you finish" when it opens
   await gate.getByText(word("Tests ordered for this visit: 1","Examens demandés pour cette consultation : 1")).waitFor();
   assert.equal(await confirm.isEnabled(),true,lang+": finishing is allowed with a test ordered and no critical result open");};
  const resumes=page.getByRole("button",{name:word(/^Continue: /,/^Continuer : |^Continuer: /)});
  const noSidewaysScroll=async step=>{
   const m=await page.evaluate(()=>{const list=document.querySelector("[data-own-consultations]");return {page:document.documentElement.scrollWidth-window.innerWidth,list:list?list.scrollWidth-list.clientWidth:0,
    // Names what stands past the right edge, so a failure says which element to correct.
    // Hidden table headings are left out (they are clipped to one pixel), and words are measured as well as boxes: a word can stand out of its box.
    past:[...document.querySelectorAll("body *")].filter(e=>!e.closest("thead")).flatMap(e=>{
     const own=[...e.childNodes].filter(n=>n.nodeType===3&&n.data.trim()).map(n=>{const r=document.createRange();r.selectNodeContents(n);return [r.getBoundingClientRect().right,n.data.trim().slice(0,30)];});
     return [[e.getBoundingClientRect().right,""],...own].filter(([right])=>right>window.innerWidth+0.01).map(([right,words])=>e.tagName+"."+String(e.getAttribute("class")??"")+" "+words+" "+right);}).slice(0,8)};});
   assert.ok(m.page<=0,lang+" "+step+": the page scrolls sideways by "+m.page+"px: "+m.past.join(" | "));
   assert.ok(m.list<=0,lang+" "+step+": the list scrolls sideways by "+m.list+"px");
  };

  // 1. One consultation in progress: the chart opens directly on its patient and visit, and again after a reload. "Sign and finish" is there.
  await page.goto(address);
  await finish.waitFor();
  assert.deepEqual([...new Set(summaries)],[P1+"/"+V1],"the visit of the ticket is the one opened");
  assert.equal(await choose.count(),0);assert.equal(await inProgress.count(),0);
  // The patient page names the open patient on its summary card; the bar above it keeps only Change patient (owner design 2026-12-12).
  await page.locator("[data-patient-summary-card]").getByText("Synthetic patient one").first().waitFor();
  await page.reload();
  await finish.waitFor();
  assert.equal(await choose.count(),0);
  await noSidewaysScroll("chart open");
  const kept=await page.evaluate(({P1,V1,T1})=>{
   const stored=JSON.stringify({local:{...localStorage},session:{...sessionStorage}});
   return {address:location.pathname+location.search+location.hash,stored:[P1,V1,T1].some(id=>stored.includes(id))};
  },{P1,V1,T1});
  assert.deepEqual(kept,{address:"/"+lang,stored:false},"no identifier in the address or in browser storage");

  // 1b. Found by the signed-in journey: the first thing a doctor entered in a consultation drawer was thrown away (the first key press of
  //     a typed title; the whole text when it was pasted or filled in one go). Every character stays, and the unsaved-input guard is armed.
  {
   const form=page.locator('[data-clinical-drawer="note"]'),noteTitle=form.getByRole("textbox",{name:word(/^Note title/,/^Titre de la note/)}),subjective=form.getByRole("textbox",{name:word(/^History — starts from the triage answers/,/^Anamnèse — part des réponses du triage/)});
   const drawer=page.locator('[data-clinical-drawer="note"]');
   await page.locator('button[data-open-drawer="note"]').first().click();
   await noteTitle.click();
   await page.keyboard.type("Fever",{delay:20});
   assert.equal(await noteTitle.inputValue(),"Fever",lang+": every key press in the note title is kept, the first included");
   await page.keyboard.press("Escape");
   await page.getByRole("button",{name:word("Keep editing","Continuer la saisie"),exact:true}).waitFor();
   assert.equal(await drawer.count(),1,lang+": Escape does not throw typed text away");
   // A reload is the clean way out here: nothing was saved, and the next drawer starts from nothing typed.
   await page.reload();await finish.waitFor();
   await page.locator('button[data-open-drawer="note"]').first().click();
   await subjective.fill("Headache for two days");
   assert.equal(await subjective.inputValue(),"Headache for two days",lang+": text entered in one go (paste, autofill) is kept");
   await page.reload();await finish.waitFor();
  }

  // 2. Finish after the reload, the reply lost twice: one automatic retry, then "Try again"; the three requests are the identical command.
  //    Finish is outlined (the chart's filled action is the next step of the consultation); its question names the patient.
  assert.equal(await finish.getAttribute("class"),"cvw-secondary","Finish is outlined, at the end of the action row");
  // The gate refuses while a critical result for this patient waits for acknowledgement, then allows once none is open.
  critical=[{patientId:P1,status:"OPEN"}];
  await finish.click();
  await gate.getByRole("alert").filter({hasText:word("A critical result for this patient has not been acknowledged yet","Un résultat critique de ce patient n’a pas encore été acquitté")}).waitFor();
  assert.equal(await confirm.isDisabled(),true,lang+": finishing is refused while a critical result is unacknowledged");
  await gate.getByRole("button",{name:word("Cancel","Annuler"),exact:true}).click();
  critical=[];
  lose=2;
  await openFinish();
  assert.match(await page.locator("#cw-gate-h").innerText(),/Synthetic patient one/,"the list names the patient being finished");
  await confirm.click();
  const noReply=page.getByRole("alert").filter({hasText:word("The answer did not arrive","La réponse n’est pas arrivée")});
  await noReply.waitFor();
  assert.equal(await page.evaluate(()=>window.pushed??null),null,"not back on the queue before the finish is confirmed");
  await noReply.getByRole("button",{name:word("Try again","Réessayer"),exact:true}).click();
  await page.waitForFunction(()=>Boolean(window.pushed));
  assert.equal(await page.evaluate(()=>window.pushed),roleHomes.M05);
  assert.equal(sent.length,3);
  assert.deepEqual(sent.map(s=>s.id),[T1,T1,T1]);
  assert.equal(sent[0].body.action,"COMPLETE");assert.equal(sent[0].body.expectedRevision,6);assert.match(sent[0].body.commandId,UUID);
  assert.deepEqual(sent.slice(1).map(s=>JSON.stringify(s.body)),Array(2).fill(JSON.stringify(sent[0].body)),"the retry and Try again repeat the identical request");

  // 3. Several consultations in progress: they are listed, one "Resume consultation" each; the chosen one opens on its own visit.
  own=[first,second];summaries.length=0;
  await page.goto(address);
  await inProgress.waitFor();
  assert.equal(await resumes.count(),2);
  assert.equal(await finish.count(),0);
  await page.locator("[data-own-consultations]").getByText("Synthetic patient two").waitFor();
  await noSidewaysScroll("several in progress");
  if(!phone)assert.equal(Math.round((await resumes.nth(1).boundingBox()).height),32,"row control height on a desktop");
  if(phone){
   const box=await resumes.nth(1).boundingBox();
   assert.ok(box.x>=0&&box.x+box.width<=375&&Math.round(box.height)===48,"the resume button is on screen, on one line, at touch height");
  }
  await choose.waitFor();
  await resumes.nth(1).click();
  await finish.waitFor();
  assert.deepEqual([...new Set(summaries)],[P2+"/"+V2]);
  assert.equal(await inProgress.count(),0);

  // 4. None: the patient picker, as before. The drawn page keeps its "Open consultations" card and says there is none; no row, no Continue.
  own=[];
  await page.goto(address);
  await choose.waitFor();
  await page.getByText(word("You have no consultation in progress.","Vous n’avez aucune consultation en cours."),{exact:true}).waitFor();
  assert.equal(await page.locator("[data-own-consultations]").count(),0);assert.equal(await resumes.count(),0);assert.equal(await finish.count(),0);

  // 5. The list cannot be read: that is said (never shown as "none"), the picker stays usable, and trying again restores the consultation.
  own=[first];ownStatus=503;summaries.length=0;
  await page.goto(address);
  const unread=page.getByText(word("Your consultations in progress could not be read","Vos consultations en cours n’ont pas pu être lues"));
  await unread.waitFor();await choose.waitFor();
  await noSidewaysScroll("unreadable");
  ownStatus=200;
  await page.getByRole("button",{name:word("Try again","Réessayer"),exact:true}).click();
  await finish.waitFor();
  assert.deepEqual([...new Set(summaries)],[P1+"/"+V1]);

  // 6. Finish when the queue cannot be read: said as such with "Try again", nothing is sent, and "Finishing" never stays on screen.
  //    An ended session offers the sign-in page. A ticket that has left the queue is said, and Finish goes with it.
  const sentBefore=sent.length;
  queueStatus=503;
  await openFinish();await confirm.click();
  const unreadQueue=page.getByRole("alert").filter({hasText:word("The consultation queue could not be read, so nothing was sent","La file de consultation n’a pas pu être lue")});
  await unreadQueue.waitFor();
  assert.equal(await page.getByRole("dialog").count(),0);assert.equal(await finish.count(),1);
  queueStatus=401;
  await unreadQueue.getByRole("button",{name:word("Try again","Réessayer"),exact:true}).click();
  const ended=page.locator('[data-finish-status="login"]');
  await ended.waitFor();
  assert.match(await ended.innerText(),phone?/Votre session a expiré\. Reconnectez-vous\./:/Your session has ended\. Sign in again\./);
  assert.equal(await ended.getByRole("link",{name:word("Sign in","Se connecter"),exact:true}).getAttribute("href"),"/login");
  queueStatus=200;own=[];
  await openFinish();await confirm.click();
  await page.locator('[data-finish-status="gone"]').getByText(word("This patient is no longer in your consultation queue","Ce patient n’est plus dans votre file de consultation")).waitFor();
  assert.equal(await finish.count(),0,"a ticket that left the queue cannot be finished again");
  assert.equal(sent.length,sentBefore,"nothing was sent while the queue could not confirm the ticket");
  assert.equal(await page.evaluate(()=>window.pushed??null),null,"not sent back to the queue: nothing was finished here");
  await noSidewaysScroll("finish refused");

  assert.deepEqual(errors,[]);
  await page.close();console.log(lang+" passed at "+(phone?375:1280)+"px: restore one, reload, finish with lost replies, several listed, none, unreadable then retried, finish with an unread queue, an ended session and a ticket that left.");
 }
}finally{
 await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));
 await rm(temp,{recursive:true,force:true});
}
