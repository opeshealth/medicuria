/**
 * Clocking in with the gate and badge codes, in a real browser with invented answers: a lost answer or a slow gate never records a person
 * twice or as the wrong person.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-attendance-capture-"));
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",ID="33333333-3333-4333-8333-333333333333";
let browser,mode="normal",hold=null,groups=0,access={self:true,attendant:true,workday:true};
const posts=[],errors=[],gatePosts=[],witnessPosts=[],badgeOps=[],gets=[];let lostBadge=null;
const badge="Medicuria:BADGE:1:"+A,gate="Medicuria:GATE:1:"+B;
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve:()=>resolve()};};
try{
 const loader=path.join(temporary,"loader.cjs");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 const css=path.join(temporary,"css.cjs");await writeFile(css,'module.exports=function(){return "export default new Proxy({},{get:(_,key)=>String(key)});";};');
 const link=path.join(temporary,"link.js");await writeFile(link,'import React from "react";export default function Link({children,...props}){return <a {...props}>{children}</a>;}');
 const entry=path.join(temporary,"entry.tsx");await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {Attendance} from ${JSON.stringify(process.env.ATTENDANCE_SOURCE||path.join(root,"apps/web/components/hr/Attendance.tsx"))};import {StaffBadge} from ${JSON.stringify(path.join(root,"apps/web/components/hr/StaffBadge.tsx"))};import {WorkforceAttendance} from ${JSON.stringify(path.join(root,"apps/web/components/hr/WorkforceAttendance.tsx"))};createRoot(document.getElementById("root")).render(<React.StrictMode>{location.search==="?attendance"?<WorkforceAttendance lang="fr"/>:<><Attendance/><StaffBadge lang="en" active id="${A}" number="STAFF01" name="Staff Fixture"/></>}</React.StrictMode>);`);
 // One file: the script is put into the page without an address, so a part loaded later could not be found and the page would stay empty.
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.[jt]sx?$/,exclude:/node_modules/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules")],alias:{"next/link":link,react:path.dirname(require.resolve("react/package.json")),"react-dom":path.dirname(require.resolve("react-dom/package.json"))}},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});const page=await browser.newPage();page.on("pageerror",e=>errors.push(e.name));
 await page.route("https://attendance.fixture/**",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="en"><meta charset="utf-8"><div id="root"></div></html>'});return;}
  if(url.pathname==="/api/operations/proxy/M29/facility-profile/display"){assert.equal(req.method(),"GET");await route.fulfill({status:404,json:{error:"profile_not_configured"}});return;}
  // The gate attendant's other card, consultation arrivals, is not this test's subject: this person may not read it, so it stays hidden.
  // The words typed to find a person are asked in the body, never in the address (people_search_words.test.mjs).
  if(url.pathname==="/api/hr/search/staff"){assert.equal(req.method(),"POST");assert.ok(req.postDataJSON().q);
   await route.fulfill({json:{items:[{id:A,familyName:"Alpha",givenName:"Fixture",staffNumber:"A"},{id:B,familyName:"Beta",givenName:"Fixture",staffNumber:"B"}],page:0,size:25,total:2}});return;}
  if(url.pathname.startsWith("/api/")&&!url.pathname.startsWith("/api/hr/proxy/")){await route.fulfill({status:403,json:{error:"permission_denied"}});return;}
  const endpoint=url.pathname.replace("/api/hr/proxy/","");
  if(req.method()==="GET")gets.push(endpoint);
  if(endpoint==="gate/access"){await route.fulfill({json:access});return;}
  if(endpoint==="me/workday"){
   await route.fulfill({json:{date:"2026-11-29",timeZone:"Africa/Douala",staffNumber:"STAFF01",attendance:[],shifts:[],lastGate:{enteredAt:"2026-11-29T08:00:00Z",exitedAt:null}}});return;
  }
  if(endpoint==="staff/"+A+"/badge"||endpoint==="staff/"+A+"/badge/revoke"){
   badgeOps.push(endpoint);
   if(lostBadge){
    lostBadge.push(req.headers()["idempotency-key"]);
    if(lostBadge.length===1){await route.abort("failed");return;}
    await route.fulfill({json:{scan:null,staffNumber:"STAFF01",revision:3}});return;
   }
   await route.fulfill({json:endpoint.endsWith("/revoke")?{status:"REVOKED",revision:2}:{scan:badge,staffNumber:"STAFF01",revision:1}});return;
  }
  if(endpoint==="gate/intent"){
   await route.fulfill({json:{origin:"https://gate.fixture",challenge:"a".repeat(64)}});return;
  }
  if(endpoint==="gate/punch"){
   gatePosts.push({body:req.postDataJSON(),key:req.headers()["idempotency-key"]});
   if(gatePosts.length===1){await route.abort("failed");return;}
   await route.fulfill({json:{visitId:ID,commandId:req.headers()["idempotency-key"],staffNumber:"STAFF01",direction:req.postDataJSON().direction,gate:"NORTH",at:"2026-11-29T08:00:00Z"}});return;
  }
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
 await page.route("https://gate.fixture/attest",async route=>{
  witnessPosts.push(route.request().postData());
  await route.fulfill({contentType:"text/plain",body:"SYNTHETIC_GATE_PROOF"});
 });
 await page.goto("https://attendance.fixture/");await page.addScriptTag({path:path.join(temporary,"bundle.js")});
 assert.deepEqual(errors,[],"the page starts without an error");
 if(!process.env.ATTENDANCE_SOURCE){
  // The camera receives pixels from a real QR encoder. The browser's decoder runs unchanged.
  async function cameraImage(url){
   await page.evaluate(async src=>{
    const img=new Image();img.src=src;await img.decode();
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{configurable:true,value:async()=>{
     const canvas=document.createElement("canvas");canvas.width=canvas.height=480;
     const ctx=canvas.getContext("2d");ctx.imageSmoothingEnabled=false;ctx.fillStyle="white";ctx.fillRect(0,0,480,480);ctx.drawImage(img,24,24,432,432);
     const stream=canvas.captureStream(10);stream.getVideoTracks()[0].requestFrame();window.fixtureStream=stream;return stream;
    }});
   },url);
  }
  await page.setViewportSize({width:360,height:780});
  await page.getByRole("button",{name:"Staff ID badge",exact:true}).click();
  await page.getByRole("button",{name:"Issue or replace badge"}).click();
  assert.equal(badgeOps.length,0);
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  const image=await page.getByAltText("Staff attendance QR code").getAttribute("src");
  await cameraImage(image);
  await page.getByRole("button",{name:"Print staff ID"}).click();
  // The badge is laid out inside the frame of the one print preview.
  const printed=page.frameLocator("[data-print-preview] iframe").locator(".mp-page article.sb");
  assert.equal(await printed.locator("img").getAttribute("src"),image);
  assert.equal(await printed.locator("p").last().textContent(),"Staff ID · STAFF01");
  // Each part opens in front of the page; it is closed before the next one is opened.
  const part=name=>page.getByRole("button",{name,exact:true}).first();
  const shut=async()=>{for(let i=0;i<4&&await page.locator("dialog[open]").count();i++){await page.locator("dialog[open]").last().getByRole("button",{name:"Close",exact:true}).first().click();await page.waitForTimeout(80);}assert.equal(await page.locator("dialog[open]").count(),0);};
  await shut();await part("Scan a staff ID").click();
  await page.getByRole("button",{name:"Check in",exact:true}).click();
  await page.getByText("The result is unconfirmed. Retry this crossing.").waitFor();
  assert.equal(await page.evaluate(()=>window.fixtureStream.getTracks()[0].readyState),"ended");
  await page.getByRole("button",{name:"Retry this crossing"}).click();
  // The answer of the gate carries the payroll number only, and the page calls it so (lib/hr/staff-number.ts).
  await page.getByText(/Check-in recorded.*Staff number \(payroll\) STAFF01/).waitFor();
  assert.deepEqual(gatePosts[0],gatePosts[1]);
  assert.deepEqual(gatePosts[0].body,{scan:badge,direction:"IN",proof:"SYNTHETIC_GATE_PROOF"});
  assert.deepEqual(witnessPosts,["a".repeat(64)]);
  const poster=path.join(temporary,"poster.html");
  execFileSync(process.execPath,[path.join(root,"tools/m24_gate_poster.mjs"),B,poster]);
  const posterImage=(await readFile(poster,"utf8")).match(/<img src="([^"]+)"/)[1];
  await cameraImage(posterImage);
  await page.getByRole("button",{name:"Check out",exact:true}).click();
  await page.getByText("This QR code does not match this scanner.").waitFor();
  assert.equal(gatePosts.length,2);
  await shut();
  await part("My shifts and attendance").click();
  await page.getByText("Scan at the gate",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Check out",exact:true}).click();
  await page.getByText(/Check-out recorded/).waitFor();
  assert.equal(gatePosts.length,3);assert.equal(gatePosts.at(-1).body.scan,gate);
  assert.deepEqual(witnessPosts,["a".repeat(64),"a".repeat(64)+"."+gate]);
  await shut();await part("Staff ID badge").click();
  await page.getByRole("button",{name:"Revoke badge"}).click();
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await page.getByText("Badge revoked",{exact:true}).waitFor();
  assert.equal(await page.getByAltText("Staff attendance QR code").count(),0);
  assert.deepEqual(badgeOps,["staff/"+A+"/badge","staff/"+A+"/badge/revoke"]);
  // The service never returns a badge code twice: a retry after a lost reply must end with a clear next step.
  lostBadge=[];
  await page.getByRole("button",{name:"Issue or replace badge"}).click();
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await page.getByRole("button",{name:"Retry the same request"}).click();
  await page.getByText(/its code is shown only once/).waitFor();
  assert.equal(lostBadge.length,2);assert.equal(lostBadge[0],lostBadge[1]);
  assert.equal(await page.getByAltText("Staff attendance QR code").count(),0);
  assert.equal(await page.getByRole("button",{name:"Issue or replace badge"}).count(),1);
  lostBadge=null;await shut();
  groups+=8;
  await page.setViewportSize({width:1280,height:900});
 }
 // The form opens in front, from the button of the page head (page actions stand in the page head, never under or beside the list).
 await page.locator('select:has(option[value="fr"])').first().selectOption("en");await page.locator("[data-head-actions]").getByRole("button",{name:"Record attendance",exact:true}).click();await page.locator("dialog[open] #ca-i").waitFor();await page.locator("#at-sq").fill("fi");await page.getByRole("button",{name:/Alpha, Fixture/}).click();
 await page.locator("#ca-d").fill("29/11/2026");await page.locator("#ca-i").fill("29/11/2026 08:00");await page.locator("#ca-o").fill("29/11/2026 16:00");
 // Use the existing form's action, independent of localized section wording.
 const submit=page.locator("#ca-i").locator("xpath=ancestor::dialog[1]").getByRole("button",{name:/^(Record attendance|Enregistrer)/}).first();
 mode="network";hold={started:defer(),release:defer()};await submit.click();await hold.started.promise;
 if(process.env.ATTENDANCE_REPRO==="1"){
  const editable=await page.locator("#ca-i").isEnabled(),staffEditable=await page.getByRole("button",{name:/Beta, Fixture/}).isEnabled();assert.equal(editable,true);assert.equal(staffEditable,true);
  await page.locator("#ca-i").fill("29/11/2026 09:00");await page.getByRole("button",{name:/Beta, Fixture/}).click();mode="normal";hold.release.resolve();await page.waitForFunction(()=>!document.querySelector("#ca-i").value);hold=null;mode="empty";await page.locator("#ca-i").fill("29/11/2026 09:00");await submit.click();await page.waitForFunction(()=>!document.querySelector("#ca-i").value);
  console.log(JSON.stringify({baseline:true,pendingInputsEditable:editable,pendingStaffEditable:staffEditable,newerInputErased:true,empty2xxClearsDraft:true,submittedStaff:"synthetic-A",liveWrites:false}));
 }else{
  assert.equal(await page.locator("#ca-i").isDisabled(),true);assert.equal(await page.locator("#ca-d").isDisabled(),true);assert.equal(await page.locator("#ca-o").isDisabled(),true);assert.equal(await page.locator("#at-sq").isDisabled(),true);assert.equal(await page.getByRole("button",{name:/Beta, Fixture/}).isDisabled(),true);groups++;
  // Programmatic events cannot bypass the synchronous pending guard.
  await page.locator("#ca-i").evaluate(el=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set;setter.call(el,"2026-11-29T09:00");el.dispatchEvent(new Event("input",{bubbles:true}));});
  hold.release.resolve();hold=null;await page.getByRole("alert").first().waitFor();assert.equal(await page.locator("#ca-i").inputValue(),"29/11/2026 08:00");groups++;
  for(const failure of ["denied","null","empty","wrong-staff","wrong-date","wrong-time"]){
   mode=failure;await submit.click();await page.getByRole("alert").first().waitFor();assert.equal(await page.locator("#ca-i").inputValue(),"29/11/2026 08:00");assert.equal(posts.at(-1).key,posts[0].key);assert.deepEqual(posts.at(-1).body,posts[0].body);groups++;
  }
  mode="normal";await submit.click();await page.waitForFunction(()=>document.querySelector("#ca-i").value==="");assert.equal(posts.at(-1).key,posts[0].key);groups++;
  await page.locator("#ca-i").fill("29/11/2026 09:00");await page.locator("#ca-o").fill("29/11/2026 17:00");mode="network";await submit.click();await page.getByRole("alert").first().waitFor();assert.notEqual(posts.at(-1).key,posts[0].key);groups++;
  const previousKey=posts.at(-1).key;await page.getByRole("button",{name:/Beta, Fixture/}).click();await submit.click();await page.getByRole("alert").first().waitFor();assert.equal(posts.at(-1).body.staffId,B);assert.notEqual(posts.at(-1).key,previousKey);groups++;
  await page.locator('select:has(option[value="fr"])').first().selectOption("fr",{force:true});assert.equal(await page.locator("#ca-i").inputValue(),"29/11/2026 09:00");assert.equal(await page.locator("#ca-o").inputValue(),"29/11/2026 17:00");groups++;
  if(!process.env.ATTENDANCE_SOURCE){
   access={self:false,attendant:true,workday:false};gets.length=0;
   await page.setViewportSize({width:320,height:740});
   await page.goto("https://attendance.fixture/?attendance");await page.addScriptTag({path:path.join(temporary,"bundle.js")});
   await page.getByRole("button",{name:"Scanner un badge du personnel",exact:true}).click();
   await page.getByRole("button",{name:"Pointer la sortie"}).waitFor();
   assert.equal(await page.getByText("Mes horaires et ma présence").count(),0);
   assert.ok(gets.every(path=>path==="gate/access"));groups++;
   access={self:true,attendant:false,workday:true};gets.length=0;
   await page.reload();await page.addScriptTag({path:path.join(temporary,"bundle.js")});
   await page.getByRole("button",{name:"Mes horaires et ma présence",exact:true}).click();
   await page.getByText("Scanner au poste de garde",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Pointer la sortie"}).waitFor();
   assert.equal(await page.getByText("Scanner un badge du personnel",{exact:true}).count(),0);
   assert.ok(gets.every(path=>path==="gate/access"||path==="me/workday"));groups++;
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({assertionGroups:groups,syntheticCommands:posts.length,liveWrites:false,liveHospitalIntegration:false,reactErrors:errors.length}));
 }
}finally{hold?.release.resolve();await browser?.close();if(!temporary.startsWith(path.join(tmpdir(),"medicuria-attendance-capture-")))throw Error("Unsafe cleanup");await rm(temporary,{recursive:true,force:true});}
