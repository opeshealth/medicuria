// Runs the actual consultation queue in Chromium with synthetic transport replies and the real style sheets.
// Drawing 2026-12-13: the row's main action is Attend (START); Call, Call again, Record no answer, Finish, Triage and Remove are in the row's
// "More" menu; the stage tabs are Waiting (waiting and called) and In consultation; a # column comes first.
// The drawn columns (2026-12-13 rebuild): # · Patient · MRN · Reason for visit · Waiting time · Acuity · Action. There is no status column:
// a called patient, a patient who left and a colleague's consultation are said under the waiting time. The drawn queue has no Refresh
// button (it reads again every 15 seconds); a read "asked for" here is that read, with the pointer and the focus out of the list.
// English at 1280px and French at 375px: call, no answer, reload, call again; a ticket that changed; a reply lost once and twice
// (the identical request is repeated with the same command id); start consultation (the chart opens on the visit the answer names);
// resume consultation for the clinician's own ticket; a colleague's consultation as a plain state; no sideways scroll.
// A second page per language covers the review of 2026-12: names still loading, a list that does not move under the pointer or the
// focus ("Show changes"), Finish asking the chart's question, one sentence per refusal, the removal form, and the layout from 320px to 1440px.
// The synthetic transport answers a repeated command id as the contract says (first answer, replay true).
// PostgreSQL and server authorization are covered separately by ConsultationMissedCallPgIntegrationTest and ConsultationOneTicketPgIntegrationTest.
// CI: .github/workflows/nav-m03-triage-browser.yml, job consultation-missed-call. Locally: PLAYWRIGHT_CORE_PATH and CHROME_PATH name the driver and the browser,
// and WEB_HARNESS_NODE_MODULES (one or more folders) names where next, react, react-dom and lucide-react are installed when that is not ./node_modules.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

// The hospital profile arrives after the first paint, so a time is read until it is the hospital's.
const shows=async(cell,expected)=>{for(let i=0;i<60&&!expected.test(await cell.innerText());i++)await new Promise(r=>setTimeout(r,100));assert.match(await cell.innerText(),expected);};

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const {webpack}=require("next/dist/compiled/webpack/webpack");
const temp=await mkdtemp(path.join(tmpdir(),"consultation-missed-call-"));
const ME="0a0a0a0a-aaaa-4aaa-8aaa-aaaaaaaaaaaa",COLLEAGUE="0b0b0b0b-bbbb-4bbb-8bbb-bbbbbbbbbbbb",VISIT="44444444-4444-4444-8444-444444444444";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
let server,browser;
try{
 const web=path.join(root,"apps/web");
 const source=path.join(web,"components/triage/ConsultationQueue.tsx");
 const loader=path.join(temp,"tsx.cjs"),css=path.join(temp,"css.cjs"),link=path.join(temp,"link.cjs"),entry=path.join(temp,"entry.jsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(text){return ts.transpileModule(text,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText}`);
 // The real style sheets, so layout can be measured: a module sheet gets one prefix per file (as the build gives each its own names), the global sheet is used as written.
 await writeFile(css,`const path=require("node:path"),fs=require("node:fs");module.exports=function(text){
  const module=/\\.module\\.css$/.test(this.resourcePath),prefix=path.basename(this.resourcePath).replace(/\\W/g,"_")+"__";
  let sheet=text.replace(/\\/\\*[\\s\\S]*?\\*\\//g,"").replace(/@import\\s+"([^"]+)";/g,(_,file)=>fs.readFileSync(path.resolve(path.dirname(this.resourcePath),file),"utf8"));
  if(module)sheet=sheet.replace(/\\.(-?[A-Za-z_][\\w-]*)/g,"."+prefix+"$1");
  return "const s=document.createElement('style');s.textContent="+JSON.stringify(sheet)+";document.head.appendChild(s);export default "+(module?"new Proxy({},{get:(_,name)=>typeof name==='string'?"+JSON.stringify(prefix)+"+name:undefined})":"{}")+";";
 }`);
 // The queue opens the chart through a link: the stand-in keeps the link's contract (href, onNavigate may cancel) and reports the navigation.
 await writeFile(link,`const React=require("react");module.exports=function Link({children,onClick,onNavigate,prefetch,href,...props}){
  return React.createElement("a",{...props,href,onClick:event=>{onClick?.(event);if(event.defaultPrevented)return;event.preventDefault();let cancelled=false;onNavigate?.({preventDefault(){cancelled=true;}});if(!cancelled)window.__navigate(href);}},children);};`);
 const workspaceEntry=path.join(web,"lib/clinical-notes-and-diagnoses/clinical-workspace-entry.ts");
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";
 import ${JSON.stringify(path.join(web,"app/globals.css"))};
 import {ConsultationQueue} from ${JSON.stringify(source)};
 import {CurrentStaff} from ${JSON.stringify(path.join(web,"components/app-shell/CurrentStaff.tsx"))};
 import {takeClinicalWorkspaceEntry} from ${JSON.stringify(workspaceEntry)};
 window.__navigate=href=>{window.chartOpened={href,context:takeClinicalWorkspaceEntry()};};
 createRoot(document.getElementById("root")).render(React.createElement(CurrentStaff.Provider,{value:${JSON.stringify(ME)}},React.createElement("main",null,React.createElement(ConsultationQueue,{lang:location.pathname.slice(1)}))));`);
 const compiler=webpack({mode:"development",devtool:false,entry,output:{path:temp,filename:"queue.js"},
  plugins:[new webpack.ProvidePlugin({process:require.resolve("next/dist/compiled/process/browser")})],
  module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
  resolve:{extensions:[".tsx",".ts",".mjs",".js",".json"],modules:process.env.WEB_HARNESS_NODE_MODULES?process.env.WEB_HARNESS_NODE_MODULES.split(path.delimiter):[path.join(root,"node_modules")],alias:{"next/link$":link}}});
 await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(()=>{
  if(error||stats?.hasErrors())reject(error||new Error(stats.toString({all:false,errors:true})));else resolve();
 })));
 const script=await readFile(path.join(temp,"queue.js"));
 server=createServer(async(req,res)=>{
  if(req.url==="/queue.js"){res.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8"});res.end(script);return;}
  const font=/^\/fonts\/inter\/([A-Za-z-]+\.woff2)$/.exec(req.url);
  if(font){try{const bytes=await readFile(path.join(web,"public/fonts/inter",font[1]));res.writeHead(200,{"Content-Type":"font/woff2"});res.end(bytes);}catch{res.writeHead(404);res.end();}return;}
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
  res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/queue.js"></script></body></html>');
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});

 // The second page: three patients, a registry that answers when the test lets it, and a queue the test changes between reads.
 async function reviewed(lang,phone){
  // The device is set to another time zone than the hospital: times on the screen must be the hospital's (M02 setting), not the device's.
  const page=await browser.newPage({viewport:{width:phone?375:1280,height:900},timezoneId:"America/Bogota"});
  await page.route("**/api/operations/proxy/M29/facility-profile/display",r=>r.fulfill({json:{configured:false,timeZone:"Africa/Douala",values:{}}}));
  const errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(4500);
  const word=(en,fr)=>phone?fr:en;
  const ticket=(n,extra)=>({entryId:n+"1111111-1111-4111-8111-111111111111",patientId:n+"2222222-2222-4222-8222-222222222222",pointId:"33333333-3333-4333-8333-333333333333",
   encounterId:null,triageCaseId:null,source:"TRIAGE",// Queued today: a ticket of an earlier day carries its own mark, which is not what this page checks.
   state:"WAITING",revision:1,pointNameEn:"Room A",pointNameFr:"Salle A",queuedAt:new Date(Date.now()-30*60000).toISOString(),calledAt:null,startedAt:null,startedBy:null,
   priorityCode:null,priorityLabelEn:null,priorityLabelFr:null,emergency:false,paymentState:"PAID",...extra});
  const A=ticket("a",{queueNumber:7,ageYears:36,waitedMinutes:95}),B=ticket("b",{waitedMinutes:12}),
   C=ticket("c",{emergency:true,priorityCode:"P1",priorityLabelEn:"Immediate",priorityLabelFr:"Immédiat",paymentState:"PENDING",waitedMinutes:1});
  const names={[A.patientId]:"Awa Synthetic",[B.patientId]:"Bihnwi Synthetic-Longname Ngwasiri",[C.patientId]:"Che Synthetic"};
  const api="/api/clinical/triage/consultation/queue",sent=[],nameReads={};
  let queue=[A,B],queueStatus=200,reads=0,next=null,openGate;
  const gate=new Promise(resolve=>{openGate=resolve;});
  await page.route("**/api/registry/proxy/read/**",async r=>{
   const id=Object.keys(names).find(k=>r.request().url().includes(k));nameReads[id]=(nameReads[id]??0)+1;
   await gate;await r.fulfill({json:{patientId:id,legalName:names[id]}});
  });
  await page.route("**/api/hr/proxy/staff-directory",r=>r.fulfill({json:{items:[{id:"55555555-5555-4555-8555-555555555555",userRef:COLLEAGUE,displayName:"Synthetic colleague",role:"General practitioner",department:"Outpatients"}]}}));
  await page.route("**"+api,r=>{reads++;return queueStatus===200?r.fulfill({json:{entries:queue,assignedPoints:1,hidden:0,truncated:false}}):r.fulfill({status:queueStatus,json:{status:queueStatus}});});
  await page.route("**"+api+"/*",async r=>{
   assert.equal(r.request().method(),"POST","a request to a ticket is a command");
   const body=r.request().postDataJSON(),id=r.request().url().split("/").pop();sent.push(body);
   // A refusal the test has prepared: what the service did meanwhile is applied first, then the answer is given.
   if(next){const refusal=next;next=null;refusal.meanwhile?.();return r.fulfill({status:refusal.status,json:{status:refusal.status,code:refusal.code}});}
   const e=queue.find(x=>x.entryId===id);
   if(!e||body.expectedRevision!==e.revision)return r.fulfill({status:409,json:{status:409,code:"stale_revision"}});
   e.revision++;
   const state={CALL:"CALLED",NO_ANSWER:"WAITING",START:"IN_CONSULTATION",COMPLETE:"COMPLETED",REMOVE:"REMOVED"}[body.action];
   if(body.action==="COMPLETE"||body.action==="REMOVE")queue=queue.filter(x=>x!==e);else e.state=state;
   return r.fulfill({json:{entryId:id,state,revision:e.revision,encounterId:e.encounterId,replay:false}});
  });
  // The screen also READS the doctor's own later stages (GET my-stages) on opening and once a minute. A read is not a command: it is answered
  // here (this route is asked before the one above) and counted apart, so "sent" holds every command and nothing else.
  let stageReads=0;
  await page.route("**"+api+"/my-stages",r=>{
   assert.equal(r.request().method(),"GET","the later stages are only read");stageReads++;
   return r.fulfill({json:{investigations:[],completed:[],hidden:0,truncated:false,unavailable:[]}});
  });
  // It also READS the hospital's own numbers for the queue (GET home-settings: after how many hours a ticket of an earlier day is passed over).
  await page.route("**"+api+"/home-settings",r=>{
   assert.equal(r.request().method(),"GET","the queue's settings are only read here");
   return r.fulfill({json:{version:0,oldTicketHours:6,reasonLookbackDays:90,followUpLookbackDays:365}});
  });
  await page.context().addCookies([{url:"https://127.0.0.1",name:"__Host-synq_ops_csrf",value:"synthetic-session",secure:true}]);
  await page.goto("http://127.0.0.1:"+server.address().port+"/"+lang);
  const rowOf=e=>page.locator('tr[data-entry="'+e.entryId+'"]');
  const inRow=(e,en,fr)=>rowOf(e).getByRole("button",{name:word(en,fr),exact:true});
  // The row's "More" menu (a disclosure): opened when it is not already open. Only one row's menu is open at a time.
  const moreOf=e=>rowOf(e).locator("[data-more]");
  const openMore=async e=>{const b=moreOf(e);if(await b.getAttribute("aria-expanded")!=="true")await b.click();await rowOf(e).locator("[data-more-menu]").waitFor();};
  const stageTab=key=>page.locator('[data-tab-key="'+key+'"]');
  const order=()=>page.locator("tr[data-entry]").evaluateAll(rows=>rows.map(r=>r.dataset.entry));
  const ids=(...list)=>list.map(e=>e.entryId);
  const held=page.locator("[data-queue-held]"),showChanges=page.getByRole("button",{name:word("Show changes","Afficher les changements"),exact:true});
  const status=page.locator("[data-queue-status]"),refusal=kind=>page.locator('[data-queue-refusal="'+kind+'"]');
  // A read with no click and no key: what the 15-second refresh does, without moving the pointer or the focus.
  const quietRefresh=async()=>{const before=reads;await page.evaluate(()=>window.dispatchEvent(new Event("online")));while(reads===before)await page.waitForTimeout(20);await page.waitForTimeout(80);};
  const readAgain=async()=>{await page.mouse.move(0,0);await page.evaluate(()=>document.activeElement?.blur?.());await quietRefresh();};

  // 7. Names still loading: the row says so (never "Name not known"). Commands wait unless the row already identifies the patient
  //    by the day's queue number; reading the triage record does not wait. The wait shown is the server's count.
  await rowOf(B).waitFor();
  assert.equal(await page.locator('[data-name="loading"]').count(),2);
  assert.match(await rowOf(A).locator("td").first().innerText(),/^\s*1\s*$/,"the # column numbers the rows");
  assert.equal(await rowOf(B).locator("td").nth(1).innerText().then(text=>text.trim()),word("Loading name…","Chargement du nom…"));
  assert.match(await rowOf(A).locator("td").nth(1).innerText(),phone?/Chargement du nom…\s+36 ans · N°\s7/:/Loading name…\s+36 years · No\. 7/);
  assert.equal(await page.getByText(word("Name not known","Nom inconnu")).count(),0);
  assert.ok(await inRow(A,"Consult","Consulter").isEnabled(),"the queue number identifies the patient while the name loads");
  await openMore(A);
  assert.ok(await inRow(A,"Call","Appeler").isEnabled());
  await openMore(B);
  assert.equal(await rowOf(A).locator("[data-more-menu]").count(),0,"one menu open at a time");
  for(const [en,fr] of [["Call","Appeler"],["Consult","Consulter"]])assert.ok(await inRow(B,en,fr).isDisabled(),en+" waits for the name");
  assert.ok(await rowOf(B).getByRole("button",{name:/^(Remove|Retirer)/}).isDisabled());
  assert.ok(await rowOf(B).getByRole("button",{name:/^Triage/}).isEnabled());
  assert.ok(await moreOf(B).isEnabled(),"the More button itself never waits");
  assert.match(await rowOf(A).locator("td").nth(4).innerText(),/1 h 35\s*min/);assert.match(await rowOf(B).locator("td").nth(4).innerText(),/12\s*min/);
  openGate();
  await rowOf(B).getByText(names[B.patientId]).waitFor();
  assert.equal(await page.locator('[data-name="read"]').count(),2);
  assert.ok(await inRow(B,"Call","Appeler").isEnabled());
  // The buttons are named by their words and described by the patient's name; the small ones (More, Triage, Remove) carry the name in their own.
  assert.equal(await inRow(B,"Call","Appeler").evaluate(b=>document.getElementById(b.getAttribute("aria-describedby")).textContent),names[B.patientId]);
  assert.equal(await inRow(B,"Consult","Consulter").evaluate(b=>document.getElementById(b.getAttribute("aria-describedby")).textContent),names[B.patientId]);
  assert.equal(await moreOf(B).getAttribute("aria-label"),word("More actions: ","Plus d’actions\u00a0: ")+names[B.patientId]);
  await openMore(A);
  assert.equal(await rowOf(A).getByRole("button",{name:word("Triage: Awa Synthetic","Triage\u00a0: Awa Synthetic"),exact:true}).count(),1);
  await readAgain();await readAgain();
  assert.deepEqual(nameReads,{[A.patientId]:1,[B.patientId]:1},"a name already read is not read again at each refresh");
  assert.equal(await page.locator('[data-consultation-queue] button:not([role="tab"])').evaluateAll(all=>all.filter(b=>!b.closest("dialog")&&!b.textContent.trim()).length),0,"every button of the queue has its words (shown, or kept for assistive technology where the drawing shows a sign)");
  assert.equal(await page.locator('[data-consultation-queue] [data-more-menu] button').evaluateAll(all=>all.filter(b=>!b.querySelector("svg")).length),0,"every item of the More menu has its icon");

  // 8. The pointer is on a row when the queue changes (an emergency arrives, the order changes): no row moves, none is inserted.
  //    A line says what waits; "Show changes" lays the list out again and the focus goes to the status line.
  // Row A's More menu (opened above) is closed first: on a phone its items lie over row B.
  if(await moreOf(A).getAttribute("aria-expanded")==="true")await moreOf(A).click();
  await rowOf(B).locator("td").nth(1).hover();
  const topBefore=await rowOf(A).evaluate(r=>r.getBoundingClientRect().top);
  queue=[C,B,A];
  await quietRefresh();
  await held.waitFor();
  if(process.env.QUEUE_SHOTS)await page.screenshot({path:path.join(process.env.QUEUE_SHOTS,"queue-"+lang+"-held.png"),fullPage:true});
  assert.deepEqual(await order(),ids(A,B),"the rows under the pointer did not move");
  assert.equal(await rowOf(A).evaluate(r=>r.getBoundingClientRect().top),topBefore,"the line that announces the change moves no row");
  assert.match(await held.innerText(),phone?/La file a changé\.\s+Nouveaux patients\s: 1 \(urgences\s: 1\) · Ordre modifié/:/The queue has changed\.\s+New patients: 1 \(emergencies: 1\) · Order changed/);
  assert.equal(await held.getAttribute("data-tone"),"urgent");
  assert.match(await stageTab("waiting").innerText(),/3/,"the stage counts follow the latest read");
  await showChanges.click();
  await rowOf(C).waitFor();
  assert.deepEqual(await order(),ids(C,B,A));
  assert.equal(await held.count(),0);
  assert.equal(await status.innerText(),word("The queue is up to date.","La file est à jour."));
  assert.ok(await status.evaluate(line=>document.activeElement===line),"the focus is on the status line");
  assert.equal(await rowOf(C).getAttribute("data-emergency"),"true");
  assert.match(await rowOf(C).locator("td").nth(5).innerText(),phone?/Urgence\s+Immédiat\s+Paiement non validé/:/Emergency\s+Immediate\s+Payment not cleared/);
  // Drawn cell: "Not set" on screen, the full "Priority not set" for screen readers (visually hidden, so innerText has both).
  assert.match(await rowOf(B).locator("td").nth(5).innerText().then(text=>text.trim()),phone?/^Priorité non définie\s+Non définie$/:/^Priority not set\s+Not set$/);
  // Drawn cell: the full "Waiting 12 min" for screen readers (visually hidden, so innerText has both), then the waiting time on screen.
  assert.match(await rowOf(B).locator("td").nth(4).innerText().then(text=>text.trim()),phone?/^Attente\s:\s.*\d+.*min\s+\d+\s*min$/:/^Waiting\s.*\d+.*min\s+\d+\s*min$/,"a waiting patient shows the waiting time only");
  assert.deepEqual(await page.locator("tr[data-entry] td[data-number]").allInnerTexts().then(all=>all.map(x=>x.trim())),["1","2","3"]);

  // 9. The keyboard focus is in the list when a patient leaves the queue: the row stays where it is, says so, and offers nothing.
  await page.mouse.move(0,0);
  await inRow(A,"Consult","Consulter").focus();
  queue=[C,A];
  await quietRefresh();
  await page.waitForFunction(id=>document.querySelector('tr[data-entry="'+id+'"]')?.hasAttribute("data-gone"),B.entryId);
  assert.deepEqual(await order(),ids(C,B,A));
  assert.match(await rowOf(B).locator("td").nth(4).innerText(),phone?/N’est plus dans cette file/:/No longer in this queue/);
  assert.equal(await rowOf(B).getByRole("button").count(),0);
  assert.match(await held.innerText(),phone?/Sortis ou passés à une autre étape\s: 1/:/Left or changed stage: 1/);
  await showChanges.click();
  await rowOf(B).waitFor({state:"detached"});
  assert.deepEqual(await order(),ids(C,A));

  // 10. Finish on a row asks the chart's question and names the patient; nothing is sent before the answer. A patient being seen
  //     shows since when, not a waiting time that keeps counting.
  Object.assign(A,{state:"IN_CONSULTATION",revision:A.revision+1,startedBy:ME,startedAt:"2026-01-01T10:42:00Z",encounterId:VISIT});
  await readAgain();
  // A patient being seen is under "In consultation"; Finish is in the row's More menu, which stays open behind the question.
  await stageTab("in_consultation").click();
  const finish=inRow(A,"Finish","Terminer"),dialog=page.getByRole("dialog");
  await openMore(A);
  await finish.waitFor();
  await shows(rowOf(A).locator("td").nth(4),phone?/Pris en charge\s+Depuis .*11:42/:/Being seen\s+Since .*11:42/);
  assert.doesNotMatch(await rowOf(A).locator("td").nth(4).innerText(),/\d\s*min/);
  await finish.click();
  await dialog.waitFor();
  assert.match(await dialog.innerText(),phone?/Terminer cette consultation\s\?[\s\S]*Awa Synthetic/:/Finish this consultation\?[\s\S]*Awa Synthetic/);
  assert.equal(sent.length,0,"nothing is sent before the question is answered");
  await dialog.getByRole("button",{name:word("Cancel","Annuler"),exact:true}).last().click();
  await dialog.waitFor({state:"hidden"});
  assert.equal(sent.length,0);
  assert.ok(await finish.evaluate(b=>document.activeElement===b),"the focus returns to Finish");
  await finish.click();
  await dialog.getByRole("button",{name:word("Finish consultation","Terminer la consultation"),exact:true}).click();
  await rowOf(A).waitFor({state:"detached"});
  assert.deepEqual(sent.map(b=>b.action),["COMPLETE"]);
  assert.equal(await status.innerText(),word("Consultation finished for Awa Synthetic.","Consultation terminée pour Awa Synthetic."));
  // The In consultation list is now empty: the focus goes to the status line. Under Waiting the next patient's Attend leads the row.
  assert.deepEqual(await order(),[]);
  await page.waitForFunction(()=>document.activeElement?.matches("[data-queue-status]"));
  await stageTab("waiting").click();
  assert.deepEqual(await order(),ids(C));
  assert.equal(await rowOf(C).locator("[data-main]").innerText().then(text=>text.trim()),word("Consult","Consulter"));

  // 11. One sentence per refusal. A colleague has just started this patient: said as such, and the row becomes a plain state.
  next={status:409,code:"state_conflict",meanwhile:()=>Object.assign(C,{state:"IN_CONSULTATION",revision:C.revision+1,startedBy:COLLEAGUE,startedAt:new Date().toISOString(),encounterId:VISIT})};
  await openMore(C);
  await inRow(C,"Call","Appeler").click();
  await refusal("taken").waitFor();
  //     The colleague's consultation is under "In consultation", as a plain state.
  await stageTab("in_consultation").click();
  assert.match(await refusal("taken").innerText(),phone?/Un collègue vient de commencer la consultation de Che Synthetic/:/A colleague has just started the consultation for Che Synthetic/);
  assert.equal(await rowOf(C).locator("[data-with-colleague]").count(),1);
  assert.equal(await rowOf(C).getByRole("button",{name:/^(Call|Appeler|Start|Commencer|Resume|Reprendre|Finish|Terminer)/}).count(),0);
  //     Not allowed for this person (the web layer answers 404 for the service's 403 as well): the sentence covers both, and blames nobody.
  Object.assign(C,{state:"WAITING",revision:C.revision+1,startedBy:null,startedAt:null,encounterId:null});
  await readAgain();
  await stageTab("waiting").click();
  next={status:404,code:"not_found"};
  await openMore(C);
  await inRow(C,"Call","Appeler").click();
  await refusal("denied").waitFor();
  assert.match(await refusal("denied").innerText(),phone?/«\sAppeler\s» ne vous est pas possible pour Che Synthetic/:/“Call” is not available to you for Che Synthetic/);
  assert.equal(await refusal("taken").count(),0,"one message at a time");

  // 12. The removal form (from the row's More menu): the focus goes to the reason, an empty reason is said next to the field, Escape
  //     closes it and returns the focus to the row's More button. The field is 16px, so a phone does not zoom into it.
  const remove=rowOf(C).getByRole("button",{name:/^(Remove|Retirer)/});
  await openMore(C);
  await remove.click();
  const reason=rowOf(C).getByRole("textbox");
  await reason.waitFor();
  assert.ok(await reason.evaluate(field=>document.activeElement===field&&parseFloat(getComputedStyle(field).fontSize)>=16));
  await rowOf(C).getByRole("button",{name:word("Confirm removal","Confirmer le retrait"),exact:true}).click();
  assert.equal(await reason.getAttribute("aria-invalid"),"true");
  assert.equal(await reason.evaluate(field=>document.getElementById(field.getAttribute("aria-describedby")).textContent),word("Give the reason before removing the patient from the queue.","Indiquez le motif avant de retirer le patient de la file."));
  assert.deepEqual(sent.map(b=>b.action),["COMPLETE","CALL","CALL"],"an empty reason sends nothing");
  await sideways("removal form");
  await reason.press("Escape");
  await reason.waitFor({state:"detached"});
  assert.ok(await moreOf(C).evaluate(b=>document.activeElement===b),"the focus returns to the row's More button");
  assert.equal(await moreOf(C).getAttribute("aria-expanded"),"false");

  // 13. The layout, with the longest labels of each language, at the room a phone, a tablet and a desktop really give the list.
  //     No sideways scroll, no word or time cut in two, no button outside its row or over another, row controls at their height.
  Object.assign(C,{state:"CALLED",revision:C.revision+1,calledAt:new Date().toISOString()});
  queue=[C,ticket("d",{state:"IN_CONSULTATION",startedBy:COLLEAGUE,startedAt:"2026-01-01T10:42:00Z",encounterId:VISIT,patientId:B.patientId,waitedMinutes:40}),ticket("e",{patientId:A.patientId,queueNumber:"A-012",waitedMinutes:5})];
  await readAgain();
  // Measured under Waiting (C called, e waiting: one Attend each); the colleague's consultation d is under In consultation.
  await page.locator('tr[data-entry^="e1111111"]').waitFor();
  assert.match(await stageTab("in_consultation").innerText(),/1/);
  for(const width of [320,375,516,768,772,948,1024,1200,1280,1440]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   const m=await page.evaluate(()=>{
    const queue=document.querySelector("[data-consultation-queue]"),list=queue.querySelector(".list-rows-wrap"),cut=[],out=[],over=[],heights=[];
    const walker=document.createTreeWalker(queue.querySelector("tbody"),NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
     if(node.parentElement.closest(".visually-hidden"))continue;
     for(const found of node.data.matchAll(/[^\s\u00a0\-]+/g)){
      const range=document.createRange();range.setStart(node,found.index);range.setEnd(node,found.index+found[0].length);
      if(range.getClientRects().length>1)cut.push(found[0]);
     }
    }
    for(const time of queue.querySelectorAll("[class*='nowrap']"))if(time.getClientRects().length>1)cut.push(time.textContent);
    for(const row of queue.querySelectorAll("tbody tr")){
     const box=row.getBoundingClientRect(),buttons=[...row.querySelectorAll("button,a")].map(b=>({name:b.textContent,box:b.getBoundingClientRect()}));
     for(const b of buttons){
      heights.push(Math.round(b.box.height));
      if(b.box.left<box.left-1||b.box.right>box.right+1||b.box.top<box.top-1||b.box.bottom>box.bottom+1)out.push(b.name);
     }
     for(let i=0;i<buttons.length;i++)for(let j=i+1;j<buttons.length;j++){
      const a=buttons[i].box,b=buttons[j].box;
      if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)over.push(buttons[i].name+" / "+buttons[j].name);
     }
    }
    const edge=list.getBoundingClientRect().right,wide=[...list.querySelectorAll("*")].filter(el=>el.getBoundingClientRect().right>edge+1).map(el=>el.tagName+":"+el.textContent.slice(0,30));
    return {page:document.documentElement.scrollWidth-window.innerWidth,list:list.scrollWidth-list.clientWidth,wide,cut,out,over,heights,
     main:[...queue.querySelectorAll("tbody .button-open")].map(b=>Math.round(b.getBoundingClientRect().height))};
   });
   const at=lang+" at "+width+"px: ";
   if(process.env.QUEUE_SHOTS)await page.screenshot({path:path.join(process.env.QUEUE_SHOTS,"queue-"+lang+"-"+width+".png"),fullPage:true});
   assert.ok(m.page<=0,at+"the page scrolls sideways by "+m.page+"px");
   assert.ok(m.list<=0,at+"the list scrolls sideways by "+m.list+"px: "+m.wide.join(" | "));
   assert.deepEqual(m.cut,[],at+"cut in two");
   assert.deepEqual(m.out,[],at+"outside its row");
   assert.deepEqual(m.over,[],at+"one button over another");
   assert.equal(m.main.length,2,at+"one main action per row that has one");
   for(const height of m.heights)assert.ok(width<768?height>=48:height>=32,at+"a row control is "+height+"px high");
   if(width>=768)for(const height of m.main)assert.equal(height,32,at+"main action height");
  }
  await page.setViewportSize({width:phone?375:1280,height:900});

  // 14. The queue never disappears silently. A queue this person may no longer read says so and offers a new read; an ended session
  //     says so, clears the patients from the screen and offers the sign-in page; an action refused for an ended session says nothing was recorded.
  queueStatus=403;
  await quietRefresh();
  const section=page.locator("[data-consultation-queue]");
  await page.locator('[data-queue-state="denied"]').waitFor();
  assert.match(await section.innerText(),phone?/Vous n’avez plus accès à cette file de consultation/:/You can no longer see this consultation queue/);
  assert.equal(await page.locator("tr[data-entry]").count(),0);
  queueStatus=200;
  await section.getByRole("button",{name:word("Try again","Réessayer"),exact:true}).click();
  await rowOf(C).waitFor();
  next={status:401,code:"unauthenticated",meanwhile:()=>{queueStatus=401;}};
  await inRow(C,"Consult","Consulter").click();
  await page.locator('[data-queue-state="login"]').waitFor();
  assert.match(await section.innerText(),phone?/Votre session a expiré\s: rien n’a été enregistré\. Reconnectez-vous, puis refaites l’action\./:/Your session has ended, so nothing was recorded\. Sign in again, then repeat the action\./);
  assert.equal(await page.locator("tr[data-entry]").count(),0,"no patient stays on screen after the session ended");
  assert.equal(await section.getByRole("link",{name:word("Sign in","Se connecter"),exact:true}).getAttribute("href"),"/login");
  assert.equal(await page.evaluate(()=>window.chartOpened??null),null,"a refused Start opens no chart");
  //     A person who may not read the queue at all (first read refused) still sees no queue card: the role home decides what else to show.
  queueStatus=403;
  const before=reads;
  await page.reload();
  while(reads===before)await page.waitForTimeout(20);
  await page.waitForFunction(()=>!document.querySelector("[data-consultation-queue]"));
  assert.ok(stageReads>0,"the later stages were read");
  assert.deepEqual(errors,[]);
  await page.close();console.log(lang+" passed at "+(phone?375:1280)+"px: loading names, held list and Show changes, Finish question, refusal sentences, removal form, layout from 320px to 1440px, ended session.");

  async function sideways(step){
   const m=await page.evaluate(()=>{const list=document.querySelector(".list-rows-wrap");return {page:document.documentElement.scrollWidth-window.innerWidth,list:list?list.scrollWidth-list.clientWidth:0};});
   assert.ok(m.page<=0&&m.list<=0,lang+" "+step+": sideways scroll (page "+m.page+"px, list "+m.list+"px)");
  }
 }
 for(const lang of ["en","fr"]){
  const phone=lang==="fr";
  // The device is set to another time zone than the hospital: times on the screen must be the hospital's (M02 setting), not the device's.
  const page=await browser.newPage({viewport:{width:phone?375:1280,height:900},timezoneId:"America/Bogota"});
  await page.route("**/api/operations/proxy/M29/facility-profile/display",r=>r.fulfill({json:{configured:false,timeZone:"Africa/Douala",values:{}}}));
  const errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(4500);
  // A ticket as triage or registration queues it: no visit yet, nobody has started it.
  const row={entryId:"11111111-1111-4111-8111-111111111111",patientId:"22222222-2222-4222-8222-222222222222",pointId:"33333333-3333-4333-8333-333333333333",
   encounterId:null,triageCaseId:null,source:"REGISTRATION",state:"WAITING",revision:1,pointNameEn:"Room A",pointNameFr:"Salle A",queuedAt:"2026-01-01T10:00:00Z",calledAt:null,startedAt:null,startedBy:null};
  const api="/api/clinical/triage/consultation/queue",sent=[],receipts=new Map();
  let lose=0,reads=0;
  // The queue as the contract describes it: a known command id returns its first answer (replay), a changed ticket is refused as stale.
  const apply=body=>{
   const known=receipts.get(body.commandId);
   if(known)return known.request===JSON.stringify(body)?{status:200,json:{...known.answer,replay:true}}:{status:409,json:{status:409,code:"command_id_reused"}};
   if(body.expectedRevision!==row.revision)return {status:409,json:{status:409,code:"stale_revision"}};
   row.state={CALL:"CALLED",NO_ANSWER:"WAITING",START:"IN_CONSULTATION"}[body.action];row.revision++;
   if(body.action==="CALL")row.calledAt=new Date().toISOString();
   if(body.action==="START"){row.encounterId=VISIT;row.startedBy=ME;row.startedAt="2026-01-01T10:42:00Z";}
   const answer={entryId:row.entryId,state:row.state,revision:row.revision,encounterId:row.encounterId,replay:false};
   receipts.set(body.commandId,{request:JSON.stringify(body),answer});
   return {status:200,json:answer};
  };
  await page.route("**/api/registry/proxy/read/**",r=>r.fulfill({json:{patientId:row.patientId,legalName:"Synthetic patient"}}));
  await page.route("**/api/hr/proxy/staff-directory",r=>r.fulfill({json:{items:[{id:"55555555-5555-4555-8555-555555555555",userRef:COLLEAGUE,displayName:"Synthetic colleague",role:"General practitioner",department:"Outpatients"}]}}));
  await page.route("**"+api,r=>{reads++;return r.fulfill({json:{entries:[row],assignedPoints:1,hidden:0,truncated:false}});});
  await page.route("**"+api+"/"+row.entryId,async r=>{
   const body=r.request().postDataJSON();sent.push(body);
   const result=apply(body);
   // A lost reply: the service did the work, the answer never arrives.
   if(lose>0){lose--;await r.abort("failed");return;}
   await r.fulfill({status:result.status,json:result.json});
  });
  await page.context().addCookies([{url:"https://127.0.0.1",name:"__Host-synq_ops_csrf",value:"synthetic-session",secure:true}]);
  await page.goto("http://127.0.0.1:"+server.address().port+"/"+lang);
  const word=(en,fr)=>phone?fr:en;
  const button=(en,fr)=>page.getByRole("button",{name:word(en,fr),exact:true});
  const resume=page.getByRole("link",{name:word("Resume consultation","Reprendre la consultation"),exact:true});
  const alerts=page.getByRole("alert");
  // No sideways scroll on the page or inside the list, and the row's one filled button is inside the screen at the row height (48px on a phone, 32px on a desktop).
  const layout=async step=>{
   const m=await page.evaluate(()=>{
    const list=document.querySelector(".list-rows-wrap"),filled=[...document.querySelectorAll("[data-consultation-queue] tbody td[data-action] .button-open")];
    return {page:document.documentElement.scrollWidth-window.innerWidth,list:list?list.scrollWidth-list.clientWidth:0,width:window.innerWidth,
     filled:filled.map(b=>{const box=b.getBoundingClientRect();return {left:box.left,right:box.right,height:Math.round(box.height)};})};
   });
   assert.ok(m.page<=0,lang+" "+step+": the page scrolls sideways by "+m.page+"px");
   assert.ok(m.list<=0,lang+" "+step+": the list scrolls sideways by "+m.list+"px");
   assert.ok(m.filled.length<=1,lang+" "+step+": more than one filled button in the row");
   for(const b of m.filled){
    assert.ok(b.left>=0&&b.right<=m.width,lang+" "+step+": the main button is outside the screen");
    // 32px with a mouse; on a phone at least 48px (a long French label may take two lines inside its button).
    assert.ok(phone?b.height>=48:b.height===32,lang+" "+step+": main button height "+b.height);
   }
   return m.filled.length;
  };
  const missed=button("Record no answer","Noter l’absence de réponse"),start=button("Consult","Consulter");
  const recall=button("Call again","Rappeler");
  // The row's "More" menu holds Call, Call again and Record no answer; it is opened when it is not already open.
  const more=page.locator("[data-more]");
  const openMore=async()=>{if(await more.getAttribute("aria-expanded")!=="true")await more.click();await page.locator("[data-more-menu]").waitFor();};
  const stageTab=key=>page.locator('[data-tab-key="'+key+'"]');

  // 1. Call, no answer, reload, call again offered. While waiting, "Attend" is the filled button; Call is in the More menu.
  await start.waitFor();
  assert.equal(await layout("waiting"),1);assert.equal(await start.count(),1);
  await openMore();await button("Call","Appeler").click();
  await openMore();await missed.click();
  await openMore();await recall.waitFor();
  assert.equal(await missed.count(),0);
  await page.reload();await openMore();await recall.waitFor();

  // 2. A colleague changed the ticket: the action is refused as stale, the queue is read again and the person is told the list changed.
  row.revision++;
  const readsBefore=reads;
  await recall.click();
  await alerts.filter({hasText:word("The queue changed before your action was recorded","La file a changé avant l’enregistrement de votre action")}).waitFor();
  assert.ok(reads>readsBefore,"the queue is read again after a stale revision");
  assert.equal(sent.at(-1).expectedRevision,row.revision-1);
  await openMore();
  assert.equal(await recall.count(),1,"nothing was recorded");

  // 3. The reply is lost twice: one automatic retry, then "Try again"; all three requests are the identical command.
  lose=2;
  await recall.click();
  const noReply=page.locator("[data-queue-no-reply]");
  await noReply.waitFor();await openMore();await missed.waitFor();
  assert.match(await noReply.innerText(),phone?/La réponse n’est pas arrivée\s: on ne sait pas encore si «\sRappeler\s» a été enregistré pour Synthetic patient/:/The answer did not arrive, so it is not known yet whether “Call again” was recorded for Synthetic patient/);
  await layout("no reply");
  await noReply.getByRole("button",{name:word("Try again","Réessayer"),exact:true}).click();
  await noReply.waitFor({state:"detached"});
  assert.equal(await alerts.count(),0);
  assert.deepEqual(sent.slice(-3).map(b=>JSON.stringify(b)),Array(3).fill(JSON.stringify(sent.at(-1))),"the retry and Try again repeat the identical request");
  assert.equal(row.state,"CALLED");
  assert.equal(await layout("called"),1);

  // 4. Start consultation, reply lost once: the identical request is repeated and the chart opens on the visit the answer names.
  lose=1;
  await start.click();
  await page.waitForFunction(()=>Boolean(window.chartOpened));
  const chart=await page.evaluate(()=>window.chartOpened);
  const [first,second]=sent.slice(-2);
  assert.equal(first.action,"START");assert.match(first.commandId,UUID);
  assert.deepEqual(second,first,"the lost START is repeated with the same command id and body");
  assert.deepEqual(chart.context,{patient:row.patientId,encounter:VISIT,ticketId:row.entryId});
  assert.equal(chart.href,(await import("../apps/web/lib/app-shell/workforce-routes.mjs")).screenPath("M05-S01"));
  assert.equal(await alerts.count(),0,"a lost reply never reads as a refusal");

  // 5. The clinician's own consultation, under "In consultation": "Resume consultation" is the one filled action and carries the ticket to the chart.
  await stageTab("in_consultation").click();
  await resume.waitFor();
  assert.equal(await start.count(),0);assert.equal(await missed.count(),0);
  assert.equal(await layout("in consultation"),1);
  await page.evaluate(()=>{window.chartOpened=null;});
  await resume.click();
  await page.waitForFunction(()=>Boolean(window.chartOpened));
  assert.deepEqual((await page.evaluate(()=>window.chartOpened)).context,{patient:row.patientId,encounter:VISIT,ticketId:row.entryId});

  // 6. A colleague's consultation: a plain state naming the colleague, no start, resume or finish. The position is shown in the
  //    reader's language only: a title the directory stores in English is put in its French words, never in English, inside a French sentence. The start time is in its own column.
  row.startedBy=COLLEAGUE;
  await page.reload();
  await stageTab("in_consultation").click();
  const colleague=page.locator("[data-with-colleague]");
  await colleague.filter({hasText:"Synthetic colleague"}).waitFor();
  assert.match(await colleague.innerText(),phone?/^Avec un autre clinicien\s: Synthetic colleague \(Médecin généraliste\)$/:/^With another clinician: Synthetic colleague \(General practitioner\)$/);
  await shows(page.locator("tr[data-state='IN_CONSULTATION'] td").nth(4),phone?/Pris en charge\s+Depuis .*11:42/:/Being seen\s+Since .*11:42/);
  assert.equal(await resume.count(),0);assert.equal(await start.count(),0);
  await openMore();
  assert.equal(await button("Finish","Terminer").count(),0,"the More menu of a colleague's consultation holds no Finish");
  assert.equal(await layout("with a colleague"),0);

  assert.deepEqual(sent.map(b=>b.action),["CALL","NO_ANSWER","CALL","CALL","CALL","CALL","START","START"]);
  assert.deepEqual(sent.map(b=>b.expectedRevision),[1,2,3,4,4,4,5,5]);
  for(const b of sent)assert.match(b.commandId,UUID);
  assert.equal(new Set(sent.map(b=>b.commandId)).size,5,"one command id per press, reused only for its own retries");
  assert.deepEqual(errors,[]);
  await page.close();console.log(lang+" passed at "+(phone?375:1280)+"px: call, no answer, reload, call again, changed ticket, lost replies, start, resume, colleague's consultation, layout.");
  await reviewed(lang,phone);
 }
}finally{
 await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));
 await rm(temp,{recursive:true,force:true});
}
