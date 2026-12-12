// Runs the actual consultation queue in Chromium with synthetic transport replies and the real style sheets.
// English at 1280px and French at 375px: call, no answer, reload, call again; a ticket that changed; a reply lost once and twice
// (the identical request is repeated with the same command id); start consultation (the chart opens on the visit the answer names);
// resume consultation for the clinician's own ticket; a colleague's consultation as a plain state; no sideways scroll.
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
 for(const lang of ["en","fr"]){
  const phone=lang==="fr";
  const page=await browser.newPage({viewport:{width:phone?375:1280,height:900}});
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
    const list=document.querySelector(".list-rows-wrap"),filled=[...document.querySelectorAll("[data-consultation-queue] tbody td[data-action] [class*='__primary']")];
    return {page:document.documentElement.scrollWidth-window.innerWidth,list:list?list.scrollWidth-list.clientWidth:0,width:window.innerWidth,
     filled:filled.map(b=>{const box=b.getBoundingClientRect();return {left:box.left,right:box.right,height:Math.round(box.height)};})};
   });
   assert.ok(m.page<=0,lang+" "+step+": the page scrolls sideways by "+m.page+"px");
   assert.ok(m.list<=0,lang+" "+step+": the list scrolls sideways by "+m.list+"px");
   assert.ok(m.filled.length<=1,lang+" "+step+": more than one filled button in the row");
   for(const b of m.filled){
    assert.ok(b.left>=0&&b.right<=m.width,lang+" "+step+": the main button is outside the screen");
    assert.equal(b.height,phone?48:32,lang+" "+step+": main button height");
   }
   return m.filled.length;
  };
  const missed=button("No answer","Sans réponse"),start=button("Start consultation","Commencer la consultation");
  const recall=button("Call again","Rappeler");

  // 1. Call, no answer, reload, call again offered. While waiting, "Call" is the filled button and the direct start stays available.
  await button("Call","Appeler").waitFor();
  assert.equal(await layout("waiting"),1);assert.equal(await start.count(),1);
  await button("Call","Appeler").click();await missed.click();
  await recall.waitFor();
  assert.equal(await missed.count(),0);
  await page.reload();await recall.waitFor();

  // 2. A colleague changed the ticket: the action is refused as stale, the queue is read again and the person is told the list changed.
  row.revision++;
  const readsBefore=reads;
  await recall.click();
  await alerts.filter({hasText:word("The queue changed before your action was recorded","La file a changé avant l’enregistrement de votre action")}).waitFor();
  assert.ok(reads>readsBefore,"the queue is read again after a stale revision");
  assert.equal(sent.at(-1).expectedRevision,row.revision-1);
  assert.equal(await recall.count(),1,"nothing was recorded");

  // 3. The reply is lost twice: one automatic retry, then "Try again"; all three requests are the identical command.
  lose=2;
  await recall.click();
  const noReply=page.locator("[data-queue-no-reply]");
  await noReply.waitFor();await missed.waitFor();
  assert.match(await noReply.innerText(),phone?/Le serveur n’a pas répondu/:/The server did not answer/);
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

  // 5. The clinician's own consultation: "Resume consultation" is the one filled action and carries the ticket to the chart.
  await resume.waitFor();
  assert.equal(await start.count(),0);assert.equal(await missed.count(),0);
  assert.equal(await layout("in consultation"),1);
  await page.evaluate(()=>{window.chartOpened=null;});
  await resume.click();
  await page.waitForFunction(()=>Boolean(window.chartOpened));
  assert.deepEqual((await page.evaluate(()=>window.chartOpened)).context,{patient:row.patientId,encounter:VISIT,ticketId:row.entryId});

  // 6. A colleague's consultation: a plain state with the colleague's role and the start time, no start, resume or finish.
  row.startedBy=COLLEAGUE;
  await page.reload();
  const colleague=page.locator("[data-with-colleague]");
  await colleague.filter({hasText:"General practitioner"}).waitFor();
  assert.match(await colleague.innerText(),phone?/^Avec General practitioner depuis \d/:/^With General practitioner since \d/);
  assert.equal(await resume.count(),0);assert.equal(await start.count(),0);
  assert.equal(await button("Finish","Terminer").count(),0);
  assert.equal(await layout("with a colleague"),0);

  assert.deepEqual(sent.map(b=>b.action),["CALL","NO_ANSWER","CALL","CALL","CALL","CALL","START","START"]);
  assert.deepEqual(sent.map(b=>b.expectedRevision),[1,2,3,4,4,4,5,5]);
  for(const b of sent)assert.match(b.commandId,UUID);
  assert.equal(new Set(sent.map(b=>b.commandId)).size,5,"one command id per press, reused only for its own retries");
  assert.deepEqual(errors,[]);
  await page.close();console.log(lang+" passed at "+(phone?375:1280)+"px: call, no answer, reload, call again, changed ticket, lost replies, start, resume, colleague's consultation, layout.");
 }
}finally{
 await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));
 await rm(temp,{recursive:true,force:true});
}
