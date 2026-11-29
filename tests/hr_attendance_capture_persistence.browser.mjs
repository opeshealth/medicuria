import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"synqoria-attendance-capture-"));
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",ID="33333333-3333-4333-8333-333333333333";
let browser,mode="normal",hold=null,groups=0;const posts=[],errors=[];
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve:()=>resolve()};};
try{
 const loader=path.join(temporary,"loader.cjs");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 const css=path.join(temporary,"css.cjs");await writeFile(css,'module.exports=function(){return "export default new Proxy({},{get:(_,key)=>String(key)});";};');
 const link=path.join(temporary,"link.js");await writeFile(link,'import React from "react";export default function Link({children,...props}){return <a {...props}>{children}</a>;}');
 const entry=path.join(temporary,"entry.tsx");await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {Attendance} from ${JSON.stringify(process.env.ATTENDANCE_SOURCE||path.join(root,"apps/web/components/hr/Attendance.tsx"))};createRoot(document.getElementById("root")).render(<React.StrictMode><Attendance/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.[jt]sx?$/,exclude:/node_modules/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules")],alias:{"next/link":link,react:path.dirname(require.resolve("react/package.json")),"react-dom":path.dirname(require.resolve("react-dom/package.json"))}},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});const page=await browser.newPage();page.on("pageerror",e=>errors.push(e.name));
 await page.route("https://attendance.fixture/**",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="en"><meta charset="utf-8"><div id="root"></div></html>'});return;}
  const endpoint=url.pathname.replace("/api/hr/proxy/","");
  if(req.method()==="GET"){
   const items=endpoint==="staff"?[{id:A,familyName:"Alpha",givenName:"Fixture",staffNumber:"A"},{id:B,familyName:"Beta",givenName:"Fixture",staffNumber:"B"}]:[];
   await route.fulfill({json:endpoint==="leave-policy"?{leaveTypes:[],holidays:[]}:endpoint.startsWith("leave-balances/")?[]:{items,page:0,size:25,total:items.length}});return;
  }
  assert.equal(req.method(),"POST");assert.equal(endpoint,"attendance");
  const body=req.postDataJSON(),key=req.headers()["idempotency-key"];posts.push({body,key});
  const captured=hold;if(captured){captured.started.resolve();await captured.release.promise;}
  if(mode==="network"){await route.abort("failed");return;}
  if(mode==="denied"){await route.fulfill({status:403,json:{error:"permission_denied"}});return;}
  const good={id:ID,staffId:body.staffId,workDate:body.workDate,clockIn:body.clockIn,clockOut:body.clockOut,source:"MANUAL",status:"CAPTURED",version:1};
  const data=mode==="empty"?{}:mode==="wrong-staff"?{...good,staffId:B}:mode==="wrong-date"?{...good,workDate:"2000-01-01"}:mode==="wrong-time"?{...good,clockIn:"2000-01-01T00:00:00Z"}:mode==="null"?null:good;
  await route.fulfill({status:201,json:data});
 });
 await page.goto("https://attendance.fixture/");await page.addScriptTag({path:path.join(temporary,"bundle.js")});
 await page.locator("#m26-lang").selectOption("en");await page.locator("#at-sq").fill("fi");await page.getByRole("button",{name:/Alpha, Fixture/}).click();
 await page.locator("#ca-d").fill("2026-11-29");await page.locator("#ca-i").fill("2026-11-29T08:00");await page.locator("#ca-o").fill("2026-11-29T16:00");
 const capture=()=>page.locator('section[aria-label="Manual attendance capture"] button').last();
 // Use the existing form's action, independent of localized section wording.
 const submit=page.locator("#ca-i").locator("xpath=ancestor::section").getByRole("button").last();
 mode="network";hold={started:defer(),release:defer()};await submit.click();await hold.started.promise;
 if(process.env.ATTENDANCE_REPRO==="1"){
  const editable=await page.locator("#ca-i").isEnabled(),staffEditable=await page.getByRole("button",{name:/Beta, Fixture/}).isEnabled();assert.equal(editable,true);assert.equal(staffEditable,true);
  await page.locator("#ca-i").fill("2026-11-29T09:00");await page.getByRole("button",{name:/Beta, Fixture/}).click();mode="normal";hold.release.resolve();await page.waitForFunction(()=>!document.querySelector("#ca-i").value);hold=null;mode="empty";await page.locator("#ca-i").fill("2026-11-29T09:00");await submit.click();await page.waitForFunction(()=>!document.querySelector("#ca-i").value);
  console.log(JSON.stringify({baseline:true,pendingInputsEditable:editable,pendingStaffEditable:staffEditable,newerInputErased:true,empty2xxClearsDraft:true,submittedStaff:"synthetic-A",liveWrites:false}));
 }else{
  assert.equal(await page.locator("#ca-i").isDisabled(),true);assert.equal(await page.locator("#ca-d").isDisabled(),true);assert.equal(await page.locator("#ca-o").isDisabled(),true);assert.equal(await page.locator("#at-sq").isDisabled(),true);assert.equal(await page.getByRole("button",{name:/Beta, Fixture/}).isDisabled(),true);groups++;
  // Programmatic events cannot bypass the synchronous pending guard.
  await page.locator("#ca-i").evaluate(el=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set;setter.call(el,"2026-11-29T09:00");el.dispatchEvent(new Event("input",{bubbles:true}));});
  hold.release.resolve();hold=null;await page.getByRole("alert").first().waitFor();assert.equal(await page.locator("#ca-i").inputValue(),"2026-11-29T08:00");groups++;
  for(const failure of ["denied","null","empty","wrong-staff","wrong-date","wrong-time"]){
   mode=failure;await submit.click();await page.getByRole("alert").first().waitFor();assert.equal(await page.locator("#ca-i").inputValue(),"2026-11-29T08:00");assert.equal(posts.at(-1).key,posts[0].key);assert.deepEqual(posts.at(-1).body,posts[0].body);groups++;
  }
  mode="normal";await submit.click();await page.waitForFunction(()=>document.querySelector("#ca-i").value==="");assert.equal(posts.at(-1).key,posts[0].key);groups++;
  await page.locator("#ca-i").fill("2026-11-29T09:00");await page.locator("#ca-o").fill("2026-11-29T17:00");mode="network";await submit.click();await page.getByRole("alert").first().waitFor();assert.notEqual(posts.at(-1).key,posts[0].key);groups++;
  const previousKey=posts.at(-1).key;await page.getByRole("button",{name:/Beta, Fixture/}).click();await submit.click();await page.getByRole("alert").first().waitFor();assert.equal(posts.at(-1).body.staffId,B);assert.notEqual(posts.at(-1).key,previousKey);groups++;
  await page.locator("#m26-lang").selectOption("fr");assert.equal(await page.locator("#ca-i").inputValue(),"2026-11-29T09:00");assert.equal(await page.locator("#ca-o").inputValue(),"2026-11-29T17:00");groups++;
  assert.deepEqual(errors,[]);console.log(JSON.stringify({assertionGroups:groups,syntheticCommands:posts.length,liveWrites:false,liveHospitalIntegration:false,reactErrors:errors.length}));
 }
}finally{hold?.release.resolve();await browser?.close();if(!temporary.startsWith(path.join(tmpdir(),"synqoria-attendance-capture-")))throw Error("Unsafe cleanup");await rm(temporary,{recursive:true,force:true});}
