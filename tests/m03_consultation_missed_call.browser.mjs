// Runs the actual consultation queue in Chromium with synthetic transport replies.
// PostgreSQL and server authorization are covered separately by ConsultationMissedCallPgIntegrationTest.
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
let server,browser;
try{
 const source=path.join(root,"apps/web/components/triage/ConsultationQueue.tsx");
 const loader=path.join(temp,"tsx.cjs"),css=path.join(temp,"css.cjs"),entry=path.join(temp,"entry.jsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(text){return ts.transpileModule(text,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText}`);
 await writeFile(css,'module.exports=()=> "export default {}"');
 const workspaceEntry=path.join(root,"apps/web/lib/m05/clinical-workspace-entry.ts");
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";
 import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
 import {ConsultationQueue} from ${JSON.stringify(source)};
 import {takeClinicalWorkspaceEntry} from ${JSON.stringify(workspaceEntry)};
 const router={push(href){window.chartOpened={href,context:takeClinicalWorkspaceEntry()};},prefetch(){}};
 createRoot(document.getElementById("root")).render(React.createElement(AppRouterContext.Provider,{value:router},React.createElement(ConsultationQueue,{lang:location.pathname.slice(1)})));`);
 const compiler=webpack({mode:"development",devtool:false,entry,output:{path:temp,filename:"queue.js"},
  plugins:[new webpack.ProvidePlugin({process:require.resolve("next/dist/compiled/process/browser")})],
  module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
  resolve:{extensions:[".tsx",".ts",".mjs",".js",".json"],modules:[path.join(root,"node_modules")]}});
 await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(()=>{
  if(error||stats?.hasErrors())reject(error||new Error(stats.toString({all:false,errors:true})));else resolve();
 })));
 const script=await readFile(path.join(temp,"queue.js"));
 server=createServer((req,res)=>{
  if(req.url==="/queue.js"){res.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8"});res.end(script);return;}
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end('<div id="root"></div><script src="/queue.js"></script>');
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 for(const lang of ["en","fr"]){
  const page=await browser.newPage({viewport:{width:lang==="fr"?375:1280,height:900}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(4500);
  const row={entryId:"11111111-1111-4111-8111-111111111111",patientId:"22222222-2222-4222-8222-222222222222",pointId:"33333333-3333-4333-8333-333333333333",
   encounterId:"44444444-4444-4444-8444-444444444444",source:"REGISTRATION",state:"WAITING",revision:1,pointNameEn:"Room A",pointNameFr:"Salle A",queuedAt:"2026-01-01T10:00:00Z",calledAt:null};
  const path="/api/clinical/triage/consultation/queue",sent=[];
  await page.route("**/api/registry/proxy/read/**",r=>r.fulfill({json:{patientId:row.patientId,legalName:"Synthetic patient"}}));
  await page.route("**"+path,r=>r.fulfill({json:{entries:[row],assignedPoints:1,hidden:0,truncated:false}}));
  await page.route("**"+path+"/"+row.entryId,async r=>{
   const body=r.request().postDataJSON();sent.push(body);
   const i=sent.length-1;assert.equal(body.expectedRevision,row.revision);
   row.state=["CALLED","WAITING","CALLED","IN_CONSULTATION"][i];row.revision++;
   if(body.action==="CALL")row.calledAt=new Date().toISOString();
   await r.fulfill({json:{entryId:row.entryId,state:row.state,revision:row.revision}});
  });
  await page.context().addCookies([{url:"https://127.0.0.1",name:"__Host-synq_ops_csrf",value:"synthetic-session",secure:true}]);
  await page.goto("http://127.0.0.1:"+server.address().port+"/"+lang);
  const button=(en,fr)=>page.getByRole("button",{name:lang==="fr"?fr:en,exact:true});
  const missed=button("No answer — return to waiting","Sans réponse — remettre en attente");
  const more=page.locator("[data-consultation-queue] details summary");
  await button("Call","Appeler").click();await more.click();await missed.click();
  const recall=button("Call again","Rappeler");await recall.waitFor();
  assert.equal(await missed.count(),0);
  await page.reload();await recall.click();await more.click();await missed.waitFor();
  await button("Start consultation","Commencer la consultation").click();
  await page.waitForFunction(()=>Boolean(window.chartOpened));
  const chart=await page.evaluate(()=>window.chartOpened);
  assert.deepEqual(chart.context,{patient:row.patientId,encounter:row.encounterId});
  assert.equal(chart.href,(await import("../apps/web/lib/app-shell/workforce-routes.mjs")).screenPath("M05-S01"));
  assert.equal(await missed.count(),0);
  assert.deepEqual(sent.map(b=>b.action),["CALL","NO_ANSWER","CALL","START"]);
  assert.deepEqual(sent.map(b=>b.expectedRevision),[1,2,3,4]);assert.deepEqual(errors,[]);
  await page.close();console.log(lang+" passed: call, record no answer, reload, recall, explicit start.");
 }
}finally{
 await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));
 await rm(temp,{recursive:true,force:true});
}
