/* The laboratory's drawn pages and side panel (6-laboratory.html: Samples, Worklist, Results, step(), work("crit")) in real React
 * StrictMode and Chrome with synthetic same-origin API answers. Replaces m11_lab_workspace_navigation.browser.mjs for the laboratory (R15).
 * Covers two identity checks and the label read-back at collection, a retry after a lost reply that keeps one command id, a second person
 * to receive and to validate, the critical call (the clinician named, the read-back), the correction of a released result (kept pending owner
 * decision, patient safety), save and reload, the wrong role or facility refused, English and French, and a 375px phone.
 * No live hospital integration and no acceptance claim. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {drawnFixture,fitsPhone,web,ORIGIN} from "./drawn_browser_fixture.mjs";

const STAFF="99999999-9999-4999-8999-999999999999",OTHER="abababab-abab-4bab-8bab-abababababab",DOCTOR="cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
const PA="aaaaaaaa-1111-4111-8111-111111111111",PC="cccccccc-3333-4333-8333-333333333333",PD="dddddddd-4444-4444-8444-444444444444",PE="eeeeeeee-5555-4555-8555-555555555555";
const OA="11111111-1111-4111-8111-111111111111",OC="13131313-1313-4313-8313-131313131313",OD="14141414-1414-4414-8414-141414141414",OE="15151515-1515-4515-8515-151515151515";
const SA="21212121-2121-4121-8121-212121212121",RC="31313131-3131-4131-8131-313131313131",RD="41414141-4141-4141-8141-414141414141",RE="51515151-5151-4151-8151-515151515151";
const N1="61616161-6161-4161-8161-616161616161",REPORT="71717171-7171-4171-8171-717171717171";
const frame=web("components/lab/drawn/LabDrawnFrame.tsx"),flow=web("components/lab/drawn/LabFlow.tsx"),pagesSource=web("components/lab/LabDrawnPages.tsx");
const result=(id,status,enteredBy,value)=>({resultId:id,status,enteredBy,enteredByName:"SYNTHETIC STAFF",testCode:"SYNTHETIC_A",analyteCode:"SYNTHETIC_ANALYTE",valueKind:"QUANTITY",value,unit:"SYNTHETIC_UNIT",interpretation:"NOT_EVALUATED",observedAt:"2026-12-13T08:30:00Z",specimenId:SA});
const order=(id,patient,status,extra={})=>({orderId:id,patientId:patient,status,priority:"ROUTINE",version:1,testCodes:["SYNTHETIC_A"],tests:["SYNTHETIC_A"],requestedAt:"2026-12-13T08:00:00Z",requestedByName:"SYNTHETIC DOCTOR",
 panels:[{testCode:"SYNTHETIC_A",version:1,requiredAnalytes:["SYNTHETIC_ANALYTE"]}],specimens:[],...extra});
const state={collected:false,lost:1,critical:true,denial:null,calls:[]};
const orders=()=>({
 [OA]:order(OA,PA,state.collected?"COLLECTED":"ACCEPTED",{specimens:[{specimenId:SA,orderId:OA,status:state.collected?"COLLECTED":"AWAITING_COLLECTION",accessionNo:"LABABCDEFGH23",specimenTypeCode:"SYNTHETIC_TYPE",version:1,collectedByMe:state.collected,collectedByName:"SYNTHETIC STAFF"}]}),
 [OC]:order(OC,PC,"PROCESSED"),[OD]:order(OD,PD,"PROCESSED"),[OE]:order(OE,PE,"VERIFIED",{releasedAt:"2026-12-13T09:10:00Z"})});
const results={[OA]:[],[OC]:[result(RC,"ENTERED",STAFF,"4.1")],[OD]:[result(RD,"ENTERED",OTHER,"4.2")],[OE]:[result(RE,"VERIFIED",OTHER,"5")]};
const names={[PA]:"SYNTHETIC PATIENT A",[PC]:"SYNTHETIC PATIENT C",[PD]:"SYNTHETIC PATIENT D",[PE]:"SYNTHETIC PATIENT E"};
const lab=async({method,path,body})=>{
 const rel=path.slice("/api/lab/proxy/".length);
 if(method==="POST"){
  if(rel===`specimens/${SA}/collect`){if(state.lost-->0)return [503,{error:"lab_unavailable"}];state.collected=true;return [201,{accepted:true}];}
  // The service keeps each call and gives it back with the notification: the read-back then belongs to the doctor who was reached.
  if(rel===`critical/${N1}/attempts`)state.calls.push({methodCode:body.methodCode,outcomeCode:body.outcomeCode,reachedStaffId:body.reachedStaffId});
  if(rel===`critical/${N1}/acknowledge`){state.critical=false;return [201,{accepted:true}];}
  return [201,{accepted:true}];
 }
 const all=orders();
 if(rel==="orders")return [200,{orders:[all[OA]]}];
 if(rel==="orders/status/PROCESSED")return [200,{orders:[all[OC],all[OD]]}];
 if(rel==="orders/status/VERIFIED")return [200,{orders:[all[OE]]}];
 if(rel==="worklist")return [200,{specimens:[]}];
 if(rel==="critical/open")return [200,{notifications:state.critical?[{notificationId:N1,orderId:OD,patientId:PD,testCode:"SYNTHETIC_A",analyteCode:"SYNTHETIC_ANALYTE",value:"9.9",unit:"SYNTHETIC_UNIT",interpretation:"CRITICAL_HIGH",dueAt:"2026-12-13T09:00:00Z",attempts:state.calls.length,attemptLog:state.calls,canRecordCall:true,canRecordPhoneAcknowledgement:true}]:[]}];
 if(rel.startsWith("config/"))return [200,{versions:[]}];
 const m=rel.match(/^orders\/([0-9a-f-]{36})(?:\/(results|reports))?$/);
 if(m&&all[m[1]]){if(m[2]==="results")return [200,{results:results[m[1]]}];if(m[2]==="reports")return [200,{reports:m[1]===OE?[{reportId:REPORT,releasedAt:"2026-12-13T09:10:00Z",reportVersion:1,resultIds:[RE]}]:[]}];return [200,all[m[1]]];}
 return undefined;
};
const api=async call=>{
 if(state.denial&&call.path.startsWith("/api/lab/"))return state.denial;
 if(call.path.startsWith("/api/lab/proxy/"))return lab(call);
 const who=call.path.match(/^\/api\/registry\/proxy\/read\/([0-9a-f-]{36})$/);if(who&&names[who[1]])return [200,{patientId:who[1],legalName:names[who[1]]}];
 if(call.path==="/api/diagnoses/proxy/practitioners/all")return [200,{practitioners:[{practitionerId:DOCTOR,displayName:"SYNTHETIC DOCTOR"}]}];
 return undefined;
};
const entry=`import React,{useState} from "react";import {createRoot} from "react-dom/client";
import {LabDrawnScreen} from ${JSON.stringify(frame)};import {CurrentStaff} from ${JSON.stringify(web("components/app-shell/CurrentStaff.tsx"))};import {setShellLang} from ${JSON.stringify(web("lib/app-shell/lang-sync.ts"))};
function Fixture(){const [view,setView]=useState({page:"samples",n:0});window.__view=page=>setView(v=>({page,n:v.n+1}));window.__lang=l=>{setShellLang(l);setView(v=>({...v,n:v.n+1}));};
 return <CurrentStaff.Provider value=${JSON.stringify(STAFF)}><LabDrawnScreen key={view.n} page={view.page}/></CurrentStaff.Provider>;}
createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`;

let fixture,assertions=0;const pass=()=>assertions++;
try{
 fixture=await drawnFixture({name:"lab-drawn-workspace",entry,api});
 const {page,posts,errors}=fixture;
 const dialog=()=>page.getByRole("dialog");
 const problem=async()=>(await dialog().locator('[role="alert"]').allInnerTexts()).join(" ");
 const close=async()=>{await dialog().getByRole("button",{name:/^(Close|Fermer)$/}).click();await dialog().waitFor({state:"detached"});};
 const view=async(name,heading)=>{await page.evaluate(n=>window.__view(n),name);await page.getByRole("heading",{name:heading,exact:true}).waitFor();};
 await page.getByRole("heading",{name:"Samples",exact:true}).waitFor();
 await page.getByText("SYNTHETIC PATIENT A",{exact:false}).first().waitFor();
 assert.equal(await page.getByText("All work areas").count(),0);assert.equal(await page.getByText("Still pending").count(),0,"nothing the drawing lacks");pass();

 // Collection: two identity checks, the type, the container and the label read-back are required before the command.
 await page.getByRole("button",{name:"Collect",exact:true}).click();
 await dialog().getByRole("heading",{name:"Collect sample",exact:true}).waitFor();
 const collected=dialog().getByRole("button",{name:"Collected",exact:true});
 await collected.click();assert.match(await problem(),/Tick at least two identity checks/);
 await dialog().getByLabel("Full name").check();await collected.click();assert.match(await problem(),/Tick at least two identity checks/);
 await dialog().getByLabel("Date of birth").check();
 await dialog().locator("#lc-type").selectOption("ok");await dialog().locator("#lc-cont").fill("SYNTHETIC_TUBE");
 await dialog().locator("#lc-read").fill("LABBCDEFGH234");await collected.click();assert.match(await problem(),/exactly as read from the label/);
 assert.equal(posts("/api/lab/proxy/specimens/").length,0,"nothing is sent until every check passes");pass();

 // A lost reply, then the retry: the same command id and Idempotency-Key, so the sample is collected once.
 await dialog().locator("#lc-read").fill("LABABCDEFGH23");await collected.click();
 await page.waitForFunction(()=>document.querySelector('[role="dialog"] [role="alert"]')?.textContent.trim());
 await collected.click();
 await dialog().getByText("another member of the laboratory team must receive it",{exact:false}).waitFor();
 const collects=posts(`/api/lab/proxy/specimens/${SA}/collect`);
 assert.equal(collects.length,2);assert.equal(collects[0].body.commandId,collects[1].body.commandId);assert.equal(collects[0].key,collects[1].key);assert.equal(collects[0].key,collects[0].body.commandId);
 assert.deepEqual(collects[1].body.identifiersVerified,["NAME","BIRTH_DATE"]);assert.equal(collects[1].body.labelReadback,"LABABCDEFGH23");assert.equal(collects[1].body.containerCode,"SYNTHETIC_TUBE");pass();
 // A second person receives: whoever collected sees no receipt action.
 assert.equal(await dialog().getByRole("button",{name:"Record receipt",exact:true}).count(),0);pass();
 await close();

 // Save and reload: the list reads the service again.
 await page.reload();await page.getByRole("heading",{name:"Samples",exact:true}).waitFor();
 await page.getByRole("button",{name:"Receive",exact:true}).waitFor();await page.getByRole("button",{name:"Reject",exact:true}).waitFor();pass();

 // Validation by a second person: my own entries wait, another person's can be verified.
 await view("results","Results");
 const verifyRows=page.getByRole("button",{name:"Validate",exact:true});await verifyRows.nth(1).waitFor();
 await verifyRows.nth(0).click();await dialog().getByText("another qualified person must validate them",{exact:false}).waitFor();
 assert.equal(await dialog().getByRole("button",{name:"Verify",exact:true}).count(),0);await close();
 await verifyRows.nth(1).click();await dialog().getByRole("button",{name:"Verify",exact:true}).click();
 await page.getByRole("status").getByText("Result verified",{exact:false}).first().waitFor();
 assert.equal(posts(`/api/lab/proxy/results/${RD}/verifications`)[0].body.decision,"VERIFIED");assert.equal(posts(`/api/lab/proxy/results/${RC}/verifications`).length,0);pass();
 if(await dialog().count())await close();

 // Critical result: the platform's critical alert, the clinician must be named, and the read-back is required.
 await page.getByRole("button",{name:/^Critical \(/}).click();await page.getByRole("button",{name:"Call doctor",exact:true}).click();
 await dialog().getByRole("heading",{name:"Tell the doctor: critical result",exact:true}).waitFor();
 await dialog().locator("[data-critical-alerts]").first().waitFor();assert.equal(await dialog().locator("[data-critical-alerts]").count(),1);assert.match(await dialog().innerText(),/9\.9/);
 await dialog().getByRole("button",{name:"Record acknowledgement",exact:true}).click();assert.match(await problem(),/read the result back/);
 await dialog().locator("#lk-how").selectOption("PHONE");await dialog().locator("#lk-what").selectOption("REACHED");
 await dialog().getByRole("button",{name:"Record attempt",exact:true}).click();assert.match(await problem(),/Name the clinician who was reached/);
 assert.equal(posts("/api/lab/proxy/critical/").length,0);pass();
 await dialog().locator(`#lk-who option[value="${DOCTOR}"]`).waitFor({state:"attached"});await dialog().locator("#lk-who").selectOption(DOCTOR);
 await dialog().getByRole("button",{name:"Record attempt",exact:true}).click();
 await page.getByRole("status").getByText("Contact attempt recorded",{exact:false}).first().waitFor();
 const attempt=posts(`/api/lab/proxy/critical/${N1}/attempts`);assert.equal(attempt.length,1);
 const {commandId,...said}=attempt[0].body;assert.ok(commandId);assert.deepEqual(said,{methodCode:"PHONE",outcomeCode:"REACHED",reachedStaffId:DOCTOR});
 await dialog().getByLabel("The clinician read the result back correctly").check();
 await dialog().getByRole("button",{name:"Record acknowledgement",exact:true}).click();await dialog().waitFor({state:"detached"});
 // The laboratory records what the doctor read back on the telephone: the record names the doctor of the call before it.
 const {commandId:readBackCommand,...readBack}=posts(`/api/lab/proxy/critical/${N1}/acknowledge`)[0].body;assert.ok(readBackCommand);assert.deepEqual(readBack,{readBackConfirmed:true,reachedStaffId:DOCTOR});pass();

 // A wrong verified result is corrected by a new version (kept pending owner decision, patient safety): reachable from the released report.
 await page.getByRole("button",{name:/^Released \(/}).click();await page.getByRole("button",{name:"View report",exact:true}).click();
 await dialog().getByRole("button",{name:"Correct report",exact:true}).click();
 await dialog().locator("#la-new").fill("5.5");await dialog().locator("#la-why").selectOption("Wrong value typed");
 await dialog().getByRole("button",{name:"Send for validation",exact:true}).click();
 await page.getByRole("status").getByText("Correction waits for validation",{exact:false}).first().waitFor();
 const amend=posts(`/api/lab/proxy/results/${RE}/amendments`);assert.equal(amend.length,1);assert.equal(amend[0].body.value,"5.5");assert.match(amend[0].body.reasonCode,/^WRONG_VALUE/);
 assert.equal(fixture.calls.some(c=>c.method!=="GET"&&c.method!=="POST"),false,"a verified result is never edited in place");pass();
 await close();

 // French, then a 375px phone with the side panel open.
 await page.evaluate(()=>window.__lang("fr"));await view("samples","Échantillons");
 await page.getByRole("button",{name:/^Tout \(/}).waitFor();await page.getByRole("button",{name:"Réceptionner",exact:true}).click();
 await dialog().getByRole("heading",{name:"Réceptionner l’échantillon",exact:true}).waitFor();pass();
 await page.setViewportSize({width:375,height:812});await page.waitForTimeout(100);
 assert.deepEqual(await fitsPhone(page,'[role="dialog"]'),{page:true,panel:true,small:[]});pass();
 await close();await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>window.__lang("en"));

 // Wrong role, wrong facility, signed out, switched off: refused, nothing of a patient shown, no step can be opened.
 // A refusal the frame names (no permission, signed out, switched off) replaces the page; any other refused read (wrong facility) says
 // the list could not be loaded, never an empty list.
 for(const [denial,shown] of [[[403,{error:"permission_denied"}],'section [role="alert"]'],[[401,{error:"authentication_required"}],'section [role="alert"]'],
  [[503,{error:"module_not_authorized"}],'section [role="alert"]'],[[403,{error:"facility_scope_denied"}],'[role="alert"]:has-text("The list could not be loaded")']]){
  state.denial=denial;await page.reload();
  await page.locator(shown).first().waitFor();
  assert.equal(await page.getByText("SYNTHETIC PATIENT",{exact:false}).count(),0);assert.equal(await page.getByRole("button",{name:"Receive",exact:true}).count(),0);
  assert.equal(await dialog().count(),0);pass();
 }
 state.denial=null;
 const storage=await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}));for(const id of [OA,SA,PA,N1,RE])assert.equal(storage.includes(id),false);
 assert.equal(page.url(),ORIGIN+"/");fixture.stylesheets.verify();assert.deepEqual(errors,[]);pass();
 const sha=createHash("sha256");for(const file of [frame,flow,pagesSource])sha.update(await readFile(file));
 console.log(JSON.stringify({scope:"synthetic_api_fixture_real_react_chrome_drawn_laboratory",assertions,commands:fixture.calls.filter(c=>c.method==="POST").length,sourceSHA256:sha.digest("hex"),liveHospitalIntegration:false}));
}finally{await fixture?.close();}
