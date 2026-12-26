/* Runs the real HR React component with controlled HTTP responses and synthetic personnel. Database acceptance requires separate evidence. */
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
const source=readFileSync(path.join(root,"apps/web/components/hr/Employment.tsx"),"utf8");

test("employment actions retain canonical APIs and require a matching ready employee",()=>{
 assert.ok(source.includes('rec.phase==="ready"&&rec.data?.id===staffId'));
 assert.ok(source.includes('selectedStaff.current!==scope||readyStaff.current!==scope'));
 for(const endpoint of ["staff/${s.id}/changes","staff/${s.id}/contracts","staff/${s.id}/payment-account"])
  assert.ok(source.includes(endpoint),endpoint);
 assert.ok(source.includes("positionId:s.positionId"));
 assert.ok(!source.includes("p.title===s.positionTitle"));
 assert.ok(!source.includes("localStorage")&&!source.includes("sessionStorage"));
});

test("employment source compiles without JSX errors and preserves EN/FR labels",()=>{
 const compiled=ts.transpileModule(source,{fileName:"Employment.tsx",reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
 const errors=(compiled.diagnostics||[]).filter(item=>item.category===ts.DiagnosticCategory.Error);
 assert.deepEqual(errors.map(item=>ts.flattenDiagnosticMessageText(item.messageText," ")),[]);
 assert.ok(source.includes("Switch employee?")&&source.includes("Changer d\u2019employ\u00e9 ?"));
 assert.doesNotMatch(source,/\uFFFD|\u00C3/);
});

test("employment pending writes retain input and serialize retries",()=>{
 const frame=readFileSync(path.join(root,"apps/web/components/hr/ui.tsx"),"utf8");
 assert.ok(frame.includes("[lang,setLang]=useShellLanguage()") && frame.includes("setLang(next)"));
 assert.ok(source.includes("if(pending.current||denied)return"));
 assert.match(source,/finally\{\s*pending\.current=false;setBusy\(false\)/);
 assert.ok(source.includes("<fieldset disabled={busy}"));
 assert.ok(source.includes("key:contractKey.current")&&source.includes("key:accountKey.current"));
 assert.ok(source.includes('item.staffId===staffId'));
 assert.ok(source.includes('item.kind==="notfound"&&item.code!=="none"'));
 assert.ok(source.includes('!r.data||typeof r.data!=="object"'));
});

const browserEnabled=process.env.MEDICURIA_HR_BROWSER_TESTS==="1";
test("real React HR forms preserve drafts, staff scope, retry keys and denial privacy",{skip:!browserEnabled,timeout:180000},async()=>{
 const {chromium}=require(process.env.MEDICURIA_PLAYWRIGHT_CORE||"playwright-core");
 const workspace=createRequire(path.join(root,"apps/web/package.json"));
 const webpack=workspace("next/dist/compiled/webpack/webpack").webpack;
 const directory=await mkdtemp(path.join(tmpdir(),"medicuria-hr-form-fixture-"));
 const bundleDirectory=path.join(directory,"dist");
 await mkdir(bundleDirectory);
 const loader=path.join(directory,"typescript-loader.cjs");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,esModuleInterop:true}}).outputText;};`);
 const styleLoader=path.join(directory,"styles-loader.cjs");
 await writeFile(styleLoader,'module.exports=function(source){return "const style=document.createElement(\\"style\\");style.textContent="+JSON.stringify(source)+";document.head.append(style);export default new Proxy({},{get:(_,key)=>String(key)});";};');
 const link=path.join(directory,"link.js");
 await writeFile(link,'import React from "react";export default function Link({href,children,...props}){return React.createElement("a",{...props,href},children);}');
 const entry=path.join(directory,"entry.js");
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {Employment} from ${JSON.stringify(path.join(root,"apps/web/components/hr/Employment.tsx").replaceAll("\\","/"))};createRoot(document.getElementById("root")).render(React.createElement(Employment));`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:bundleDirectory,filename:"fixture.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:styleLoader}]},resolve:{extensions:[".tsx",".ts",".js"],alias:{"next/link":link,react:path.dirname(workspace.resolve("react/package.json")),"react-dom":path.dirname(workspace.resolve("react-dom/package.json"))}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 const STAFF_A="11111111-1111-4111-8111-111111111111",STAFF_B="22222222-2222-4222-8222-222222222222";
 const POSITION_A="33333333-3333-4333-8333-333333333333",POSITION_B="44444444-4444-4444-8444-444444444444",DEPARTMENT="55555555-5555-4555-8555-555555555555";
 const records=Object.fromEntries([[STAFF_A,"Alpha"],[STAFF_B,"Beta"]].map(([id,familyName])=>[id,{id,familyName,givenName:"Synthetic",staffNumber:"SYNTHETIC-"+familyName,status:"ACTIVE",classification:"STANDARD",departmentCode:"FIXTURE",positionId:POSITION_B,positionTitle:"Same title",hireDate:"2026-01-01",terminationDate:null,lastEffectiveDate:"2026-01-01",version:1,changes:[],history:[],contracts:[]} ]));
 const fixture={cutProfile:true,lostResponse:false,appliedKeys:new Set(),histories:{[STAFF_B]:[{id:"77777777-7777-4777-8777-777777777777",staffId:STAFF_A,accountMask:"OLD-A-MASK",status:"APPROVED",createdAt:"2026-01-01T00:00:00Z",requestedBy:"synthetic"},{id:"88888888-8888-4888-8888-888888888888",staffId:STAFF_B,accountMask:"CURRENT-B-MASK",status:"APPROVED",createdAt:"2026-01-01T00:00:00Z",requestedBy:"synthetic"}]},posts:[],nextFailure:0,malformed:false,badAcknowledgement:undefined,holdPost:false,pendingPost:null,holdStaff:false,pendingStaff:null,staffDenied:0};
 const pageOf=items=>({items,page:0,size:25,total:items.length});
 const send=(response,status,data)=>{response.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});response.end(JSON.stringify(data));};
 const server=createServer(async(request,response)=>{
  const url=new URL(request.url,"http://fixture.invalid");
  if(url.pathname==="/"){response.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});response.end('<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>');return;}
  if(url.pathname==="/fixture.js"){response.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8"});response.end(await readFile(path.join(bundleDirectory,"fixture.js")));return;}
  // The words typed to find a person are asked in the body, never in the address (people_search_words.test.mjs).
  if(request.method==="POST"&&url.pathname==="/api/hr/search/staff"){let body="";for await(const chunk of request)body+=chunk;assert.ok(JSON.parse(body).q);send(response,200,pageOf(Object.values(records)));return;}
  const endpoint=url.pathname.replace("/api/hr/proxy/","");
  if(request.method==="GET"){
   if(endpoint==="organisation"){send(response,200,{departments:[{id:DEPARTMENT,code:"FIXTURE"}],positions:[{id:POSITION_A,title:"Same title",departmentId:DEPARTMENT},{id:POSITION_B,title:"Same title",departmentId:DEPARTMENT}]});return;}
   if(endpoint==="staff"){send(response,200,pageOf(Object.values(records)));return;}
   if(endpoint==="profile-reviews"){send(response,200,{links:[],credentials:[]});return;}
   if(endpoint==="changes"){send(response,200,pageOf([]));return;}
   if(endpoint==="payment-account-changes"){send(response,200,pageOf(fixture.histories[url.searchParams.get("staffId")]??[]));return;}
   if(endpoint.startsWith("staff/")){
    // The profile beside the form: first a reply cut on the way (it must not take the form down), then an empty one.
    if(endpoint.endsWith("/profile")){if(fixture.cutProfile){fixture.cutProfile=false;response.writeHead(200,{"Content-Type":"application/json"});response.end("{");return;}send(response,200,{profile:null,credentials:[]});return;}
    const id=endpoint.slice(6);
    if(fixture.staffDenied){send(response,fixture.staffDenied,{error:"not_found",details:[]});return;}
    const complete=()=>send(response,200,records[id]);
    if(id===STAFF_B&&fixture.holdStaff){fixture.pendingStaff=complete;return;}
    complete();return;
   }
  }
  if(request.method==="POST"){
   let body="";for await(const chunk of request)body+=chunk;
   fixture.posts.push({endpoint,body:JSON.parse(body),key:request.headers["idempotency-key"]});
   const complete=()=>{
    if(endpoint==="changes/apply-due"){fixture.appliedKeys.add(request.headers["idempotency-key"]);if(fixture.lostResponse){fixture.lostResponse=false;response.writeHead(200,{"Content-Type":"application/json"});response.end("{");return;}send(response,200,{applied:0});return;}
    if(fixture.nextFailure){const status=fixture.nextFailure;fixture.nextFailure=0;send(response,status,{error:status===404?"not_found":status===403?"permission_denied":"hr_unavailable",details:[]});return;}
    if(fixture.malformed){fixture.malformed=false;send(response,200,null);return;}
    if(fixture.badAcknowledgement!==undefined){const acknowledgement=fixture.badAcknowledgement;fixture.badAcknowledgement=undefined;send(response,200,acknowledgement);return;}
    send(response,201,{id:"66666666-6666-4666-8666-666666666666",staffId:endpoint.split("/")[1],version:1,status:"DRAFT"});
   };
   if(fixture.holdPost){fixture.pendingPost=complete;return;}
   complete();return;
  }
  send(response,404,{error:"fixture_endpoint_missing"});
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const origin=`http://127.0.0.1:${server.address().port}`;
 let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.MEDICURIA_CHROME_EXECUTABLE?{executablePath:process.env.MEDICURIA_CHROME_EXECUTABLE}:{})});
  const context=await browser.newContext({locale:"en-US"});
  await context.addInitScript(()=>localStorage.setItem("synq_lang","en"));
  const page=await context.newPage();
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto(origin+"/?staffId="+STAFF_A);
  await page.getByRole("heading",{level:2,name:/Alpha, Synthetic/}).waitFor();
  // The cut profile reply says so beside the form, and "Try again" reads it.
  await page.getByRole("alert").waitFor();assert.equal(await page.locator("#ct-e").count(),1,"a cut profile reply leaves the form in place");
  await page.getByRole("button",{name:"Try again",exact:true}).click();await page.waitForFunction(()=>!document.querySelector('[role="alert"]'));
  await page.locator("#em-q").fill("Synthetic");
  const target=page.getByRole("button",{name:/Beta, Synthetic/});await target.waitFor();
  await page.locator("#ct-e").fill("SYNTHETIC");
  await page.locator("#ct-a").fill("10000");
  await page.locator("#ac-t").fill("vault/synthetic-token-A");
  await target.click();
  await page.locator("dialog:modal").waitFor();
  await page.locator("dialog:modal").getByRole("button",{name:"Keep editing",exact:true}).click().catch(async error=>{
   const diagnostic=await page.evaluate(()=>({lang:document.documentElement.lang,navigatorLanguage:navigator.language,storedLanguage:localStorage.getItem("synq_lang"),dialogs:[...document.querySelectorAll("dialog")].map(node=>({open:node.open,html:node.innerHTML,buttons:[...node.querySelectorAll("button")].map(button=>({text:button.textContent,display:getComputedStyle(button).display,visibility:getComputedStyle(button).visibility,disabled:button.disabled,rect:button.getBoundingClientRect().toJSON()}))}))}));
   const artifact=path.join(tmpdir(),"medicuria-hr-keepediting-failure.json");await writeFile(artifact,JSON.stringify({scope:"synthetic_HR_fixture_only",diagnostic,errors},null,2));await page.screenshot({path:path.join(tmpdir(),"medicuria-hr-keepediting-failure.png")});console.log("HR_MODAL_FAILURE_ARTIFACT",artifact,JSON.stringify(diagnostic));throw error;
  });
  assert.equal(await page.locator("#ct-a").inputValue(),"10000");
  assert.equal(await page.locator("#ac-t").inputValue(),"vault/synthetic-token-A");
  await page.evaluate(()=>{const link=document.createElement("a");link.href="/away";link.id="global-away";link.textContent="Global navigation fixture";document.body.append(link);});
  await page.locator("#global-away").click();
  await page.getByRole("heading",{name:"Leave this page?",exact:true}).waitFor();
  await page.locator("dialog:modal").getByRole("button",{name:"Keep editing",exact:true}).click();
  assert.equal(await page.locator("#ct-a").inputValue(),"10000","global navigation cancel preserves drafts");
  fixture.holdStaff=true;
  await target.click();
  await page.getByRole("button",{name:"Discard and switch",exact:true}).click();
  await page.waitForFunction(()=>!document.getElementById("ct-e"));
  assert.equal(await page.locator("#ct-e").count(),0,"previous employee form is hidden while next employee loads");
  for(let i=0;i<50&&!fixture.pendingStaff;i++)await new Promise(resolve=>setTimeout(resolve,20));
  assert.ok(fixture.pendingStaff);fixture.holdStaff=false;fixture.pendingStaff();fixture.pendingStaff=null;
  await page.getByRole("heading",{level:2,name:/Beta, Synthetic/}).waitFor();
  assert.equal(await page.locator("#ct-e").inputValue(),"");
  assert.equal(await page.locator("#ct-a").inputValue(),"");
  assert.equal(await page.locator("#ac-t").inputValue(),"");
  assert.equal((await page.locator("body").innerText()).includes("OLD-A-MASK"),false,"wrong-employee history is filtered");
  await page.getByText("CURRENT-B-MASK",{exact:true}).waitFor();
  await page.locator("#ct-e").fill("SYNTHETIC");await page.locator("#ct-c").fill("CM");await page.locator("#ct-u").fill("XAF");await page.locator("#ct-f").fill("01/01/2027");await page.locator("#ct-a").fill("10000");
  const draftAction=page.getByRole("button",{name:"Create draft",exact:true});
  fixture.nextFailure=503;
  await draftAction.click();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.locator("#ct-a").inputValue(),"10000","retryable failures retain input");
  assert.equal(fixture.posts[0].endpoint,`staff/${STAFF_B}/contracts`);
  assert.equal(fixture.posts[0].body.positionId,POSITION_B,"authoritative position id survives duplicate titles");
  fixture.holdPost=true;
  await draftAction.evaluate(element=>{element.click();element.click();});
  for(let i=0;i<50&&!fixture.pendingPost;i++)await new Promise(resolve=>setTimeout(resolve,20));
  assert.ok(fixture.pendingPost);
  assert.equal(fixture.posts.length,2,"rapid duplicate actions issue one pending request");
  assert.equal(fixture.posts[0].key,fixture.posts[1].key,"retry reuses the same command identity");
  assert.equal(await page.locator("#ct-e").isDisabled(),true);
  assert.equal(await page.locator("#em-q").isDisabled(),true);
  await page.locator("#global-away").click();
  assert.equal(await page.getByRole("dialog").isVisible(),false,"pending command blocks navigation without a discard option");
  assert.equal(new URL(page.url()).pathname,"/");
  fixture.holdPost=false;fixture.pendingPost();fixture.pendingPost=null;
  await page.waitForFunction(()=>document.querySelector("#ct-a")?.value==="");
  await page.locator("#ct-a").fill("20000");fixture.malformed=true;
  await draftAction.click();await page.getByRole("alert").waitFor();
  assert.equal(await page.locator("#ct-a").inputValue(),"20000","malformed success must not clear unsaved input");
  assert.notEqual(fixture.posts[2].key,fixture.posts[1].key,"changed input receives a new command identity");
  fixture.badAcknowledgement={};await draftAction.click();await page.getByRole("alert").waitFor();
  assert.equal(await page.locator("#ct-a").inputValue(),"20000","empty successful JSON must not acknowledge a save");
  fixture.badAcknowledgement={id:"66666666-6666-4666-8666-666666666666",staffId:STAFF_A,version:1,status:"DRAFT"};
  await draftAction.click();await page.getByRole("alert").waitFor();
  assert.equal(await page.locator("#ct-a").inputValue(),"20000","wrong-staff acknowledgement must not clear the current draft");
  assert.equal(fixture.posts[3].key,fixture.posts[4].key,"unacknowledged retries preserve their command identity");
  await page.locator("#ac-t").fill("vault/synthetic-token-B");fixture.nextFailure=404;
  await draftAction.click();
  await page.waitForFunction(()=>!document.getElementById("ct-e"));
  assert.equal(await page.locator("#ac-t").count(),0,"authority loss scrubs payment reference fields");
  assert.equal((await page.locator("body").innerText()).includes("Beta, Synthetic"),false);
  await page.goto(origin+"/?staffId="+STAFF_A);
  await page.getByRole("heading",{level:2,name:/Alpha, Synthetic/}).waitFor();
  await page.locator("#ct-e").fill("SYNTHETIC");await page.locator("#ct-c").fill("CM");await page.locator("#ct-u").fill("XAF");await page.locator("#ct-f").fill("01/01/2027");await page.locator("#ct-a").fill("10000");
  fixture.nextFailure=403;await draftAction.click();
  await page.waitForFunction(()=>!document.getElementById("ct-e"));
  assert.equal(await page.locator("#ac-t").count(),0);
  await page.goto(origin+"/?staffId="+STAFF_A);
  await page.getByRole("heading",{level:2,name:/Alpha, Synthetic/}).waitFor();
  await page.locator("#ct-e").fill("SYNTHETIC");await page.locator("#ct-c").fill("CM");await page.locator("#ct-u").fill("XAF");await page.locator("#ct-f").fill("01/01/2027");await page.locator("#ct-a").fill("10000");
  fixture.nextFailure=401;await draftAction.click();
  await page.waitForFunction(()=>!document.getElementById("ct-e"));
  assert.equal(await page.locator("#ac-t").count(),0,"expired sessions scrub sensitive fields");
  await page.goto(origin+"/?staffId="+STAFF_A);
  await page.getByRole("heading",{level:2,name:/Alpha, Synthetic/}).waitFor();
  const applyDue=page.getByRole("button",{name:"Apply changes that are due",exact:true});
  fixture.lostResponse=true;await applyDue.click();await page.getByRole("alert").waitFor();
  const decisionRetryKey=fixture.posts.at(-1).key;
  await applyDue.click();await page.waitForFunction(()=>!document.querySelector("fieldset[aria-busy=true]"));
  assert.equal(fixture.posts.at(-1).key,decisionRetryKey,"committed decision with lost response reuses exact key");
  assert.equal(fixture.appliedKeys.size,1,"idempotent server fixture applies one decision operation");
  await applyDue.click();await page.waitForFunction(()=>!document.querySelector("fieldset[aria-busy=true]"));
  assert.notEqual(fixture.posts.at(-1).key,decisionRetryKey,"acknowledged decision permits a later distinct command");
  await page.locator("#m24-lang").selectOption("fr");
  await page.locator("#em-q").fill("Synthetic");
  await page.locator("#ct-e").fill("SYNTHETIC");
  await page.getByRole("button",{name:/Beta, Synthetic/}).click();
  await page.getByRole("button",{name:"Continuer la saisie",exact:true}).click();
  assert.equal(await page.locator("#ct-e").inputValue(),"SYNTHETIC");
  assert.equal(await page.evaluate(()=>document.documentElement.lang),"fr");
  await page.evaluate(()=>{const link=document.createElement("a");link.href="/away";link.id="global-leave";link.textContent="Global leave fixture";document.body.append(link);});
  await page.locator("#global-leave").click();
  await page.getByRole("button",{name:"Abandonner et quitter",exact:true}).click();
  await page.waitForURL("**/away");
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
  await rm(directory,{recursive:true,force:true});
 }
});
