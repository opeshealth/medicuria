/* The pharmacist's drawn dispense drawer keeps each prescription's work on that prescription (5-pharmacy.html dispense()), in real React
 * StrictMode and Chrome with synthetic same-origin API answers. Replaces m13_queue_context.browser.mjs for the pharmacist (R11): a draft never
 * moves to another prescription, a late allergy or interaction read never shows under another patient, a dispense list for another order is
 * refused, refused commands stop the flow, and no record is kept in the browser or the address. No live clinical writes. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {drawnFixture,defer,web,ORIGIN} from "./drawn_browser_fixture.mjs";

const PA="aaaaaaaa-1111-4111-8111-111111111111",PC="cccccccc-3333-4333-8333-333333333333";
const OA="11111111-1111-4111-8111-111111111111",OC="66666666-6666-4666-8666-666666666666";
const DA="33333333-3333-4333-8333-333333333333",DC="77777777-7777-4777-8777-777777777777";
const source=web("components/pharmacy/drawn/PharmacyDrawnPages.tsx"),drawer=web("components/pharmacy/drawn/dispense.tsx");
let hold=null,wrongScope=false,reserveAnswer=null;
const row=(order,patient,product,quantity)=>({orderRef:order,patientRef:patient,productCode:product,quantity,unit:"UNIT",priority:"ROUTINE",orderedAt:"2026-12-13T08:00:00Z",latestDispenseStatus:null,latestDispenseId:null,stopRequested:false});
const batch=(product,id)=>({batchId:id,productCode:product,batchNo:"SYNTHETIC_BATCH_"+product.slice(-1),expiryDate:"2099-01-31",available:"10",status:"ACTIVE",locationCode:"SYNTHETIC_LOCATION"});
const screen=(order,findings)=>({orderId:order,orderVersion:1,orderStatus:"ACTIVE",status:findings?"FINDINGS":"CLEAR",contentVersion:1,
 findings:findings?[{code:"SYNTHETIC_INTERACTION",severity:"MAJOR",action:"WARN",with:[{orderId:OC,medication:"SYNTHETIC OTHER MEDICINE"}]}]:[],overrideReasonCodes:[],blocked:false,overrideRequired:false,acknowledgementRequired:findings,pharmacyReview:null});
const api=async({method,path})=>{
 const held=hold&&((path.includes("/allergies/")&&path.endsWith(PA))||(path.includes("/interactionScreen/")&&path.endsWith(OA)));
 if(held)await hold.promise;
 if(path.startsWith("/api/pharmacy/proxy/")){
  const rel=path.slice("/api/pharmacy/proxy/".length);
  if(method==="POST"){if(rel==="dispenses")return reserveAnswer??[201,{dispenseId:DA,status:"RESERVED"}];return [200,{}];}
  if(rel==="queue")return [200,[row(OA,PA,"SYNTHETIC_PRODUCT_A","2"),row(OC,PC,"SYNTHETIC_PRODUCT_C","3")]];
  if(rel==="stock")return [200,[batch("SYNTHETIC_PRODUCT_A","55555555-5555-4555-8555-555555555555"),batch("SYNTHETIC_PRODUCT_C","88888888-8888-4888-8888-888888888888")]];
  if(rel.startsWith("config/"))return [200,[]];
  if(rel===`orders/${OA}/dispenses`)return [200,[{orderRef:wrongScope?OC:OA,dispenseId:wrongScope?DC:DA,status:"RESERVED"}]];
  if(rel===`dispenses/${DA}`)return [200,{dispenseId:DA,status:"RESERVED",quantity:"2"}];
  return undefined;
 }
 if(path==="/api/registry/proxy/read/"+PA)return [200,{patientId:PA,legalName:"SYNTHETIC PATIENT A"}];
 if(path==="/api/registry/proxy/read/"+PC)return [200,{patientId:PC,legalName:"SYNTHETIC PATIENT C"}];
 if(path==="/api/allergies/proxy/summary/"+PA)return [200,{patientId:PA,assessmentState:"HAS_ALLERGIES",entries:[{substance:{text:"SYNTHETIC ALLERGEN"},clinicalStatus:"active",verificationStatus:"confirmed"}]}];
 if(path==="/api/allergies/proxy/summary/"+PC)return [200,{patientId:PC,assessmentState:"NO_KNOWN_ALLERGIES",entries:[]}];
 if(path==="/api/medication/proxy/interactionScreen/"+OA)return [200,screen(OA,true)];
 if(path==="/api/medication/proxy/interactionScreen/"+OC)return [200,screen(OC,false)];
 if(path==="/api/medication/proxy/interactionReview/"+OA)return [200,{}];
 return undefined;
};
const entry=`import React from "react";import {createRoot} from "react-dom/client";import {PharmacyDrawnPage} from ${JSON.stringify(source)};
createRoot(document.getElementById("root")).render(<React.StrictMode><PharmacyDrawnPage page="queue"/></React.StrictMode>);`;

let fixture,assertions=0;const pass=()=>assertions++;
try{
 fixture=await drawnFixture({name:"pharmacy-drawn-queue-context",entry,api});
 const {page,errors,calls}=fixture;
 const rowOf=order=>page.locator(`tr[data-row^="${order}"]`);
 const dialog=()=>page.getByRole("dialog");
 const allergyReason=()=>dialog().getByLabel(/^Why it can be given despite the allergy/);
 const open=async order=>{await rowOf(order).getByRole("button",{name:"Dispense",exact:true}).click();if(order===OA){
  // The allergy on record holds the medicine; the quantity can be typed once a reason is written.
  await allergyReason().waitFor();assert.equal(await allergyReason().inputValue(),"");await allergyReason().fill("SYNTHETIC REASON");}
  await dialog().getByLabel(/^Quantity/).waitFor();};
 const close=async()=>{await dialog().getByRole("button",{name:"Close",exact:true}).click();await dialog().waitFor({state:"detached"});};
 const commands=()=>calls.filter(c=>c.method==="POST");
 await rowOf(OC).getByText("SYNTHETIC PATIENT C",{exact:false}).waitFor();

 // A draft on prescription A never becomes prescription C's.
 await open(OA);await dialog().getByText("Allergic to SYNTHETIC ALLERGEN",{exact:false}).waitFor();
 await dialog().getByLabel(/^Quantity/).fill("1");await dialog().getByLabel("I reviewed this interaction").check();await close();
 await open(OC);await dialog().getByText("Allergy check: nothing found.",{exact:false}).waitFor();
 assert.equal(await dialog().getByLabel(/^Quantity/).inputValue(),"3");assert.equal(await allergyReason().count(),0,"the reason written for A is not offered for C");
 assert.equal(await dialog().getByLabel("I reviewed this interaction").count(),0);
 assert.equal(await dialog().getByText("SYNTHETIC ALLERGEN",{exact:false}).count(),0);assert.match(await dialog().evaluate(el=>document.getElementById(el.getAttribute("aria-labelledby"))?.textContent??""),/SYNTHETIC PATIENT C/);pass();
 await close();
 await open(OA);assert.equal(await dialog().getByLabel(/^Quantity/).inputValue(),"2","a reopened prescription starts from what was asked");
 assert.equal(await dialog().getByLabel("I reviewed this interaction").isChecked(),false);pass();
 // More than was asked is refused before any command.
 await dialog().getByLabel("I reviewed this interaction").check();await dialog().getByLabel(/^Quantity/).fill("5");
 await dialog().getByRole("button",{name:"Reserve stock and mark ready",exact:true}).click();
 assert.match((await dialog().locator('[role="alert"]').innerText()),/not above what was asked/);assert.equal(commands().length,0);pass();
 await close();

 // A late allergy or interaction read for A never shows under C.
 hold=defer();await rowOf(OA).getByRole("button",{name:"Dispense",exact:true}).click();await dialog().waitFor();await close();
 await open(OC);await dialog().getByText("Allergy check: nothing found.",{exact:false}).waitFor();
 const late=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/allergies/proxy/summary/"+PA);hold.resolve();await late;hold=null;
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.equal(await dialog().getByText("SYNTHETIC ALLERGEN",{exact:false}).count(),0);assert.equal(await dialog().getByText("SYNTHETIC OTHER MEDICINE",{exact:false}).count(),0);pass();
 await close();

 // A dispense list that belongs to another order is refused: nothing is released or prepared on it.
 // The reservation answers with its own number; only an answer without one (an older service) makes the page look in the list.
 wrongScope=true;reserveAnswer=[201,{status:"RESERVED"}];await open(OA);await dialog().getByLabel("I reviewed this interaction").check();
 await dialog().getByRole("button",{name:"Reserve stock and mark ready",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[role="dialog"] [role="alert"]')?.textContent.trim());
 assert.deepEqual(commands().map(c=>c.path),[`/api/pharmacy/proxy/orders/${OA}/notes`,"/api/pharmacy/proxy/dispenses"]);
 assert.equal(calls.some(c=>c.path.includes(DC)),false,"the other order's dispense is never read or acted on");pass();
 await close();wrongScope=false;reserveAnswer=null;

 // A refused command stops the flow and is said in the drawer; an ended sign-in keeps the drawer.
 for(const [status,error] of [[403,"permission_denied"],[404,"order_not_found"],[409,"order_version_conflict"]]){
  reserveAnswer=[status,{error}];const before=commands().length;
  await open(OA);await dialog().getByLabel("I reviewed this interaction").check();
  await dialog().getByRole("button",{name:"Reserve stock and mark ready",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[role="dialog"] [role="alert"]')?.textContent.trim());
  assert.deepEqual(commands().slice(before).map(c=>c.path),[`/api/pharmacy/proxy/orders/${OA}/notes`,"/api/pharmacy/proxy/dispenses"],status+": the reason and one refused command, nothing after it");assert.equal(await dialog().count(),1);pass();
  await close();
 }
 reserveAnswer=[401,{error:"authentication_required"}];
 await open(OA);await dialog().getByLabel("I reviewed this interaction").check();
 await dialog().getByRole("button",{name:"Reserve stock and mark ready",exact:true}).click();
 // The sign-in ended: the drawer stays with what was typed, says so, and nothing is reserved. Another person who takes the screen finds none of it.
 await page.getByText(/Your sign-in has ended/).first().waitFor();assert.equal(await dialog().count(),1);assert.equal(await dialog().getByLabel(/^Quantity/).inputValue(),"2");
 assert.equal(await dialog().getByLabel("I reviewed this interaction").isChecked(),true);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent("medicuria:session-reset",{detail:{samePerson:false}})));
 await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));pass();
 reserveAnswer=null;

 const storage=await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}));for(const id of [OA,OC,DA,DC,PA,PC])assert.equal(storage.includes(id),false);
 assert.equal(page.url(),ORIGIN+"/");fixture.stylesheets.verify();assert.deepEqual(errors,[]);pass();
 const sha=createHash("sha256");for(const file of [source,drawer])sha.update(await readFile(file));
 console.log(JSON.stringify({scope:"synthetic_API_real_React_StrictMode_Chrome_drawn_pharmacy_context",assertionGroups:assertions,commands:commands().length,sourceSHA256:sha.digest("hex"),liveClinicalIntegration:false}));
}finally{await fixture?.close();}
