/**
 * The nursing workspace: changing patient drops the old details, unsaved work asks first, and the way back leads to the list.
 * Needs the installed web packages. The browser part runs only with MEDICURIA_M10_BROWSER_TESTS set, and Chrome.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mkdtemp,writeFile,readFile,rm,mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import path from "node:path";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(import.meta.url);
const ts=require("typescript");
const source=readFileSync(path.join(root,"apps/web/components/nursing/NursingWorkbench.tsx"),"utf8");

test("nursing workflow retains approved routes, actions and safety boundaries",()=>{
 const compiled=ts.transpileModule(source,{fileName:"NursingWorkbench.tsx",reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
 assert.deepEqual((compiled.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
 for(const route of ["my-tasks","tasks-to-verify","my-handovers","/api/nursing/proxy/","/perform","/not-done","/acknowledge"])assert.ok(source.includes(route));
 assert.ok(source.includes("medicuria:navigation-change")&&source.includes('window.addEventListener("popstate"'));
 assert.ok(source.includes('state==="signin"||state==="forbidden"'));
 assert.ok(!source.includes("window.location.href="));
 assert.doesNotMatch(source,/\uFFFD|\u00c3/);
});
test("nurse layout has readable labels and one responsive work surface",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/nursing/nursing-workspace.module.css"),"utf8");
 assert.ok(source.includes('./nursing-workspace.module.css'));
 assert.doesNotMatch(source,/MEDICURIA · M10|<pre>|label=.*UUID/);
 assert.doesNotMatch(css,/font-size:21px/);assert.match(css,/font-size:var\(--type-body\)/);assert.match(css,/@media\(max-width:700px\)/);
 assert.doesNotMatch(css,/box-shadow|text-shadow|linear-gradient|transform\s*:\s*scale|text-overflow\s*:\s*ellipsis/);
});
test("nursing context changes invalidate old details and unsaved transitions require a choice",()=>{
 assert.ok(source.includes("loadingEpoch.current")&&source.includes("setPlanDoc(null);setTaskDoc(null)"));
 assert.ok(source.includes("event.stopImmediatePropagation()"));assert.ok(source.includes("<dialog"));
 assert.ok(source.includes('disabled={dirty} id="nw-task"'));
 assert.ok(source.includes('commandId(key+JSON.stringify(body))'));
});
test("real React nurse workflow carries context, protects drafts, returns to worklist and fails closed",{skip:process.env.MEDICURIA_M10_BROWSER_TESTS!=="1",timeout:180000},async()=>{
 const {chromium}=require(process.env.MEDICURIA_PLAYWRIGHT_CORE||"playwright-core");
 const workspace=createRequire(path.join(root,"apps/web/package.json"));
 const webpack=workspace("next/dist/compiled/webpack/webpack").webpack;
 const directory=await mkdtemp(path.join(tmpdir(),"medicuria-nurse-workflow-"));
 const bundleDirectory=path.join(directory,"dist");
 await mkdir(bundleDirectory);
 const loader=path.join(directory,"typescript-loader.cjs");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,esModuleInterop:true}}).outputText;};`);
 const styleLoader=path.join(directory,"styles-loader.cjs");
 await writeFile(styleLoader,'module.exports=function(source){return "const style=document.createElement(\\"style\\");style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({},{get:(_,key)=>String(key)});";};');
 const link=path.join(directory,"link.js");
 await writeFile(link,'import React from "react";export default function Link({href,children,...props}){return React.createElement("a",{...props,href},children);}');
 // The menu of the application stands beside the page: one plain link plays its part, because the page has no strip of its own any more.
 const entry=path.join(directory,"entry.js"),navigation=path.join(directory,"navigation.cjs");
 await writeFile(navigation,"exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);exports.useParams=()=>({});const router={refresh(){},push(){},replace(){},prefetch(){}};exports.useRouter=()=>router;");
 await writeFile(entry,`import ${JSON.stringify(path.join(root,"apps/web/app/globals.css").replaceAll("\\","/"))};import React from "react";import {createRoot} from "react-dom/client";import {NursingWorkbench} from ${JSON.stringify(path.join(root,"apps/web/components/nursing/NursingWorkbench.tsx").replaceAll("\\","/"))};import {screenIdForHref} from ${JSON.stringify(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs").replaceAll("\\","/"))};createRoot(document.getElementById("root")).render(React.createElement(React.Fragment,null,React.createElement("a",{href:"/workforce/nursing/shift-handover"},"Handover"),React.createElement(NursingWorkbench,{screen:screenIdForHref(location.pathname)??"M10-S01"})));`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:bundleDirectory,filename:"fixture.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:styleLoader}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],alias:{"next/link":link,"next/navigation$":navigation,react:path.dirname(workspace.resolve("react/package.json")),"react-dom":path.dirname(workspace.resolve("react-dom/package.json"))}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));

 const PATIENT="11111111-1111-4111-8111-111111111111",ENCOUNTER="22222222-2222-4222-8222-222222222222",TASK="33333333-3333-4333-8333-333333333333",PLAN="44444444-4444-4444-8444-444444444444";
 const row={taskId:TASK,patientId:PATIENT,encounterId:ENCOUNTER,categoryDisplay:"Synthetic care task",description:"Synthetic task description",status:"ASSIGNED",priority:"ROUTINE",dueAt:"2026-11-28T09:00:00Z",overdue:true,assignedTo:""};
 const fixture={deny:0,posts:[],failSave:false,malformed:false,wrongTask:false,hold:false,complete:null};
 const artifactDirectory=await mkdtemp(path.join(tmpdir(),"medicuria-nurse-ui-evidence-"));
 const send=(response,status,data)=>{response.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});response.end(JSON.stringify(data));};
 const server=createServer(async(request,response)=>{
  const url=new URL(request.url,"http://fixture.invalid");
  if(url.pathname==="/fixture.js"){response.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8"});response.end(await readFile(path.join(bundleDirectory,"fixture.js")));return;}
  if(!url.pathname.startsWith("/api/")){response.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});response.end('<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><script>window.process={env:{}}</script><div id="root"></div><script src="/fixture.js"></script></body></html>');return;}
  if(fixture.deny){send(response,fixture.deny,{error:fixture.deny===503?"module_not_authorized":"permission_denied"});return;}
  if(url.pathname==="/api/hr/proxy/me/workday"){
   const date=url.searchParams.get("date")||"2026-11-29";
   send(response,200,{date,timeZone:"Africa/Douala",shifts:[],attendance:date==="2026-11-29"?
    [{startsAt:"2026-11-29T06:00:00Z",endsAt:null,status:"CAPTURED"}]:[]});
   return;
  }
  if(request.method==="POST"){
   let body="";for await(const chunk of request)body+=chunk;fixture.posts.push({route:url.pathname,body:JSON.parse(body)});
   const complete=()=>{if(fixture.malformed){fixture.malformed=false;send(response,201,{});return;}if(fixture.failSave){fixture.failSave=false;send(response,503,{error:"nursing_unavailable"});return;}send(response,201,{planId:PLAN,status:"DRAFT",version:1});};
   if(fixture.hold){fixture.complete=complete;return;}complete();return;
  }
  if(url.pathname.endsWith("/my-tasks")||url.pathname.endsWith("/tasks-to-verify")){send(response,200,{tasks:[row]});return;}
  if(url.pathname.endsWith("/care-plans/"+PLAN)){send(response,200,{planId:PLAN,patientId:PATIENT,encounterId:ENCOUNTER,status:"DRAFT",version:1,revisions:[]});return;}
  if(url.pathname.endsWith("/care-plans")){send(response,200,{carePlans:[{planId:PLAN,status:"DRAFT",version:1}]});return;}
  if(url.pathname.endsWith("/tasks/"+TASK)){send(response,200,{...row,...(fixture.wrongTask?{patientId:"55555555-5555-4555-8555-555555555555"}:{}),version:1,events:[]});return;}
  if(url.pathname.endsWith("/my-handovers")){send(response,200,{handovers:[]});return;}
  if(url.pathname.endsWith("/policies")){send(response,200,{policies:[]});return;}
  send(response,404,{error:"not_found"});
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const origin=`http://127.0.0.1:${server.address().port}`;let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.MEDICURIA_CHROME_EXECUTABLE?{executablePath:process.env.MEDICURIA_CHROME_EXECUTABLE}:{})});
  const context=await browser.newContext({locale:"en-US",viewport:{width:1440,height:1000}});const page=await context.newPage();const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto(origin+"/workforce/nursing/ward-nursing-worklist");
  // The nurse's own shifts are on My work now, not under every nursing page.
  await page.getByRole("button",{name:"Open care plan",exact:true}).first().waitFor();assert.equal(await page.getByText("My shifts and attendance",{exact:true}).count(),0);
  await page.getByRole("button",{name:"Open care plan",exact:true}).click();
  await page.getByRole("heading",{name:"Nursing care plan",exact:true}).waitFor();
  assert.equal(new URL(page.url()).pathname,"/workforce/nursing/nursing-care-plan");
  assert.equal(new URL(page.url()).search,"");assert.equal(await page.locator("#nw-pat").getAttribute("data-patient"),PATIENT);assert.equal(await page.locator("#nw-enc").count(),0,"the patient came with the task: no second choice of patient is offered");
  await page.locator("#nw-title").fill("Synthetic care draft");
  await page.getByRole("link",{name:"Handover",exact:true}).click();
  await page.getByRole("button",{name:"Keep editing",exact:true}).click();assert.equal(await page.locator("#nw-title").inputValue(),"Synthetic care draft");
  assert.equal(await page.locator("#nw-enc").count(),0);
  fixture.failSave=true;await page.getByRole("button",{name:"Create draft",exact:true}).click();
  await page.getByText(/We do not know yet whether it was saved\. Press again: it will not be recorded twice\./).waitFor();assert.equal(await page.locator("#nw-title").inputValue(),"Synthetic care draft");
  fixture.malformed=true;await page.getByRole("button",{name:"Create draft",exact:true}).click();await page.getByText(/The answer could not be read\./).waitFor();
  assert.equal(await page.locator("#nw-title").inputValue(),"Synthetic care draft","malformed acknowledgement retains input");
  fixture.hold=true;await page.getByRole("button",{name:"Create draft",exact:true}).evaluate(element=>{element.click();element.click();});
  for(let i=0;i<50&&!fixture.complete;i++)await new Promise(resolve=>setTimeout(resolve,20));assert.ok(fixture.complete);
  assert.equal(fixture.posts.length,3);assert.equal(fixture.posts[0].body.commandId,fixture.posts[1].body.commandId);assert.equal(fixture.posts[1].body.commandId,fixture.posts[2].body.commandId);assert.equal(fixture.posts[2].body.patientId,PATIENT);assert.equal(fixture.posts[2].route.split("/encounters/")[1],ENCOUNTER+"/care-plans","the visit is named once, in the address");
  assert.equal(await page.locator("#nw-title").isDisabled(),true);fixture.hold=false;fixture.complete();fixture.complete=null;
  await page.waitForFunction(()=>!document.querySelector("fieldset[aria-busy=true]"));
  // The task page: the task is chosen there and opens in a panel over the lists.
  await page.goto(origin+"/workforce/nursing/nursing-task-execution");const outcome=page.getByRole("button",{name:"Record task outcome",exact:true});
  const choose=async id=>{await page.locator(`#nw-task option[value="${id}"]`).waitFor({state:"attached"});await page.locator("#nw-task").selectOption(id);};
  fixture.wrongTask=true;await choose(TASK);await page.locator("dialog[open]").getByText("Check the entered values.",{exact:true}).waitFor();
  assert.equal(await outcome.count(),0,"wrong-patient detail never retains active task controls");
  fixture.wrongTask=false;await page.getByRole("button",{name:"Close",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("#nw-task").value==="");assert.equal(await outcome.count(),0,"closing the task hides its command controls");
  await choose(TASK);await outcome.waitFor();assert.equal(await page.locator("#nw-task").inputValue(),TASK);
  await page.screenshot({path:path.join(artifactDirectory,"nurse-tasks-en-1440.png"),fullPage:true});
  await page.setViewportSize({width:320,height:1000});await page.screenshot({path:path.join(artifactDirectory,"nurse-tasks-en-320.png"),fullPage:true});
  await page.goto(origin+"/workforce/nursing/ward-nursing-worklist");await page.getByRole("button",{name:"Open care plan",exact:true}).first().waitFor();
  await page.goBack();await page.getByRole("heading",{name:"Tasks",exact:true,level:1}).waitFor();
  await page.evaluate(()=>localStorage.setItem("synq_lang","fr"));await page.reload();await page.getByRole("heading",{name:"Tâches",exact:true,level:1}).waitFor();
  await choose(TASK);
  for(const width of [320,768,1024,1440]){await page.setViewportSize({width,height:1000});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(overflow<=2,`overflow${width}:${overflow}`);assert.equal(await page.locator(".root").first().evaluate(element=>getComputedStyle(element).fontSize),"16px");if(width===320||width===1440)await page.screenshot({path:path.join(artifactDirectory,`nurse-tasks-fr-${width}.png`),fullPage:true});}
  assert.ok((await page.locator("body").innerText()).includes("Assign\u00e9e"));assert.doesNotMatch(await page.locator("body").innerText(),/ASSIGNED|ROUTINE|M10-S0/);
  // The owner's rule (RefusalState): what a role may not open is absent and carries no notice. So the locked page holds
  // its one empty alert region, no list, no way to add a task, no patient and no task; anything shown beside the heading would fail here.
  const locked=async()=>{await page.locator('[data-real-screen-id] [role="alert"]').waitFor({state:"attached"});assert.equal(await page.getByRole("alert",{includeHidden:true}).count(),1);
   assert.equal(await page.locator("[data-refusal]").count(),fixture.deny===503?1:0);assert.equal(await page.locator("[data-real-screen-id] :is(table,[data-nursing-kpis],[data-drawn-list],[data-nurse-new-task-open])").count(),0);};
  fixture.deny=403;await page.reload();await locked();assert.equal(await page.locator("#nw-task").count(),0);assert.equal((await page.locator("body").innerText()).includes("Synthetic care task"),false);assert.equal((await page.content()).includes(PATIENT),false);
  fixture.deny=503;await page.goto(origin+"/workforce/nursing/ward-nursing-worklist");await locked();assert.equal(await page.locator("#nw-ward").count(),0);
  assert.deepEqual(errors,[]);await writeFile(path.join(artifactDirectory,"results.json"),JSON.stringify({qualification:"real_react_chrome_synthetic_http_ui_only",clinicalAcceptance:false,passed:true,contextCarry:true,saveRetry:true,malformedAckRetention:true,wrongPatientDenial:true,denialScrubbing:true,widths:[320,768,1024,1440],languages:["en","fr"]},null,2));console.log(JSON.stringify({nurseUiArtifacts:artifactDirectory}));await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true});}
});
