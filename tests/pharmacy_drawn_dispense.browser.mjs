/* The pharmacist's drawn queue and dispense drawer (5-pharmacy.html) in real React and Chrome, with synthetic same-origin API answers.
 * Replaces m13_pharmacy_workspace.browser.mjs for the pharmacist (R11): the same purposes on the drawn pages. Covers the allergy warning, the
 * interaction review before release, a retry after a lost reply that reuses one Idempotency-Key, a different person for the second check,
 * the controlled-medicine witness, save and reload, the wrong role or facility refused, English and French, and a 375px phone.
 * No live clinical writes and no acceptance claim. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {drawnFixture,fitsPhone,web,ORIGIN} from "./drawn_browser_fixture.mjs";

const PA="aaaaaaaa-1111-4111-8111-111111111111",PB="bbbbbbbb-2222-4222-8222-222222222222";
const OA="11111111-1111-4111-8111-111111111111",OB="22222222-2222-4222-8222-222222222222";
const DA="33333333-3333-4333-8333-333333333333",DB="44444444-4444-4444-8444-444444444444",BATCH="55555555-5555-4555-8555-555555555555";
const source=web("components/pharmacy/drawn/PharmacyDrawnPages.tsx"),drawer=web("components/pharmacy/drawn/dispense.tsx");
const state={queue:{[OA]:{status:null,dispense:null},[OB]:{status:"AUTHORIZED",dispense:DB}},dispenses:{[DB]:"AUTHORIZED"},lost:1,denial:null,secondRefusal:true};
const row=(order,patient,product,quantity,priority)=>({orderRef:order,patientRef:patient,productCode:product,quantity,unit:"UNIT",priority,orderedAt:"2026-12-13T08:00:00Z",
 latestDispenseStatus:state.queue[order].status,latestDispenseId:state.queue[order].dispense,stopRequested:false});
const config=codes=>[{status:"ACTIVE",configKey:"DEFAULT",body:{codes}}];
const pharmacy=async({method,path,body})=>{
 const rel=path.slice("/api/pharmacy/proxy/".length);
 if(method==="GET"){
  if(rel==="queue")return [200,[row(OA,PA,"SYNTHETIC_PRODUCT_A","2","ROUTINE"),row(OB,PB,"SYNTHETIC_CONTROLLED_B","1","STAT")]];
  if(rel==="stock")return [200,[{batchId:BATCH,productCode:"SYNTHETIC_PRODUCT_A",batchNo:"SYNTHETIC_BATCH",expiryDate:"2099-01-31",available:"10",status:"ACTIVE",locationCode:"SYNTHETIC_LOCATION"}]];
  if(rel==="config/PREPARATION_CHECKS")return [200,config(["SYNTHETIC_LABEL_CHECKED"])];
  if(rel==="config/RECIPIENT_CHECKS")return [200,config(["SYNTHETIC_ID_CHECKED"])];
  if(rel===`orders/${OA}/dispenses`)return [200,state.queue[OA].dispense?[{orderRef:OA,dispenseId:DA,status:state.dispenses[DA]}]:[]];
  const d=rel.match(/^dispenses\/([0-9a-f-]{36})$/);
  if(d&&state.dispenses[d[1]])return [200,{dispenseId:d[1],status:state.dispenses[d[1]],quantity:d[1]===DB?"1":"2",witnessRequired:d[1]===DB}];
  return undefined;
 }
 if(rel==="dispenses"){
  // The first reply is lost (gateway timeout); the retry with the same Idempotency-Key creates the one dispense.
  if(state.lost-->0)return [504,{error:"pharmacy_unavailable"}];
  state.queue[OA]={status:"RESERVED",dispense:DA};state.dispenses[DA]="RESERVED";return [201,{dispenseId:DA,status:"RESERVED"}];
 }
 if(rel===`orders/${OA}/notes`)return [201,{noteId:"66666666-6666-4666-8666-666666666666"}];
 if(rel===`dispenses/${DA}/release-request`){state.dispenses[DA]="RELEASE_REQUESTED";state.queue[OA].status="RELEASE_REQUESTED";return [200,{status:"RELEASE_REQUESTED"}];}
 if(rel===`dispenses/${DA}/preparation`){state.dispenses[DA]="PREPARED";state.queue[OA].status="PREPARED";return [200,{status:"PREPARED"}];}
 if(rel===`dispenses/${DA}/release-consumption`&&state.secondRefusal)return [403,{error:"release_approver_must_be_independent"}];
 return [409,{error:"synthetic_fixture_refused"}];
};
const api=async call=>{
 if(state.denial&&call.path.startsWith("/api/pharmacy/"))return state.denial;
 if(call.path.startsWith("/api/pharmacy/proxy/"))return pharmacy(call);
 if(call.path==="/api/registry/proxy/read/"+PA)return [200,{patientId:PA,legalName:"SYNTHETIC PATIENT A"}];
 if(call.path==="/api/registry/proxy/read/"+PB)return [200,{patientId:PB,legalName:"SYNTHETIC PATIENT B"}];
 if(call.path==="/api/allergies/proxy/summary/"+PA)return [200,{patientId:PA,assessmentState:"HAS_ALLERGIES",entries:[{substance:{text:"SYNTHETIC ALLERGEN"},clinicalStatus:"active",verificationStatus:"confirmed"}]}];
 if(call.path==="/api/allergies/proxy/summary/"+PB)return [200,{patientId:PB,assessmentState:"NO_KNOWN_ALLERGIES",entries:[]}];
 if(call.path==="/api/medication/proxy/interactionScreen/"+OA)return [200,{orderId:OA,orderVersion:3,orderStatus:"ACTIVE",status:"FINDINGS",contentVersion:1,
  findings:[{code:"SYNTHETIC_INTERACTION",severity:"MAJOR",action:"WARN",with:[{orderId:OB,medication:"SYNTHETIC OTHER MEDICINE"}]}],overrideReasonCodes:[],blocked:false,overrideRequired:false,acknowledgementRequired:true,pharmacyReview:null}];
 if(call.path==="/api/medication/proxy/interactionScreen/"+OB)return [200,{orderId:OB,orderVersion:1,orderStatus:"ACTIVE",status:"CLEAR",contentVersion:1,findings:[],overrideReasonCodes:[],blocked:false,overrideRequired:false,acknowledgementRequired:false,pharmacyReview:null}];
 if(call.path==="/api/medication/proxy/interactionReview/"+OA&&call.method==="POST")return [200,{status:"REVIEWED"}];
 return undefined;
};
const entry=`import React,{useState} from "react";import {createRoot} from "react-dom/client";
import {PharmacyDrawnPage} from ${JSON.stringify(source)};import {setShellLang} from ${JSON.stringify(web("lib/app-shell/lang-sync.ts"))};
function Fixture(){const [n,setN]=useState(0);window.__lang=l=>{setShellLang(l);setN(x=>x+1);};return <PharmacyDrawnPage key={n} page="queue"/>;}
createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`;

let fixture,assertions=0;const pass=()=>assertions++;
try{
 fixture=await drawnFixture({name:"pharmacy-drawn-dispense",entry,api});
 const {page,posts,errors}=fixture;
 const rowOf=order=>page.locator(`tr[data-row^="${order}"]`);
 const dialog=()=>page.getByRole("dialog");
 const alertText=async()=>(await dialog().locator('[role="alert"]').allInnerTexts()).join(" ").trim();
 await page.getByRole("heading",{name:"Prescription Queue",exact:true}).waitFor();
 await rowOf(OA).getByText("SYNTHETIC PATIENT A",{exact:false}).waitFor();
 assert.equal(await page.getByText("All work areas").count(),0,"nothing the drawing lacks");pass();

 // Allergy and interaction: the drawer shows the allergy and refuses to continue until the interaction is reviewed.
 await rowOf(OA).getByRole("button",{name:"Dispense",exact:true}).click();
 await dialog().getByText("Allergic to SYNTHETIC ALLERGEN",{exact:false}).waitFor();
 await dialog().getByText("SYNTHETIC OTHER MEDICINE",{exact:false}).waitFor();
 assert.match(await dialog().evaluate(el=>document.getElementById(el.getAttribute("aria-labelledby"))?.textContent??""),/^Give medicine · SYNTHETIC PATIENT A/);
 const reserve=dialog().getByRole("button",{name:"Reserve stock and mark ready",exact:true});
 await reserve.click();
 assert.match(await alertText(),/Review the interaction first/);assert.equal(posts("/api/pharmacy/proxy/").length,0,"no command before the interaction review");pass();
 await dialog().getByLabel("I reviewed this interaction").check();
 // An allergy on record holds the medicine until somebody writes why it can be given.
 await reserve.click();
 assert.match(await alertText(),/Held: allergy/);assert.equal(posts("/api/pharmacy/proxy/").length,0,"nothing is reserved while the allergy holds it");pass();
 await dialog().getByLabel(/^Why it can be given despite the allergy/).fill("SYNTHETIC REASON");
 await reserve.click();
 assert.match(await alertText(),/Tick the preparation check/);assert.equal(posts("/api/pharmacy/proxy/").length,0);pass();
 await dialog().locator('input[type="checkbox"]').nth(1).check();

 // A lost reply, then the retry: one intent, one Idempotency-Key, so the service records one dispense.
 await reserve.click();
 await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] [role="alert"]')].some(el=>el.textContent.trim()));
 assert.equal(posts("/api/pharmacy/proxy/dispenses").length,1);
 await reserve.click();
 await page.getByRole("dialog").waitFor({state:"detached"});
 const reserves=posts("/api/pharmacy/proxy/dispenses").filter(c=>c.path==="/api/pharmacy/proxy/dispenses");
 const why=posts(`/api/pharmacy/proxy/orders/${OA}/notes`);
 assert.equal(why.length,1,"the reason is recorded once, not again by the retry");assert.match(why[0].body.note,/SYNTHETIC ALLERGEN.*SYNTHETIC REASON/);
 assert.ok(fixture.calls.indexOf(why[0])<fixture.calls.indexOf(reserves[0]),"the reason is recorded before anything is reserved");
 assert.equal(reserves.length,2);assert.ok(reserves[0].key);assert.equal(reserves[0].key,reserves[1].key,"the retry reuses the Idempotency-Key");
 assert.deepEqual(reserves[1].body,{orderRef:OA,productCode:"SYNTHETIC_PRODUCT_A",quantity:"2",unit:"UNIT",locationCode:"SYNTHETIC_LOCATION",substitutionId:null,partialReasonCode:null,restFollows:false});pass();
 const review=fixture.calls.filter(c=>c.method==="POST"&&c.path==="/api/medication/proxy/interactionReview/"+OA);
 assert.equal(review.length,1,"the interaction review is recorded before the release is asked");assert.equal(review[0].body.ifVersion,3);assert.ok(review[0].body.acknowledgement);assert.ok(review[0].body.commandId);
 const order=fixture.calls.filter(c=>c.method==="POST").map(c=>c.path.replace(/^\/api\/[a-z]+\/proxy\//,""));
 assert.ok(order.indexOf("interactionReview/"+OA)<order.indexOf(`dispenses/${DA}/release-request`));
 assert.deepEqual(posts(`/api/pharmacy/proxy/dispenses/${DA}/preparation`)[0].body,{checks:["SYNTHETIC_LABEL_CHECKED"]});pass();
 await page.getByRole("status").getByText("Sent for second check",{exact:false}).waitFor();pass();

 // Save and reload: the queue reads the server's state again.
 await page.reload();await rowOf(OA).getByRole("button",{name:"Check",exact:true}).waitFor();
 assert.match(await rowOf(OA).innerText(),/Awaiting second check/);pass();

 // Second check: a tick is required, and the service's refusal of the same person is shown, not hidden.
 await rowOf(OA).getByRole("button",{name:"Check",exact:true}).click();
 const release=dialog().getByRole("button",{name:"Release for hand over",exact:true});
 await release.click();assert.match(await alertText(),/Tick the check/);assert.equal(posts(`/api/pharmacy/proxy/dispenses/${DA}/release-consumption`).length,0);
 await dialog().getByLabel("Right patient, medicine, dose and expiry checked").check();await release.click();
 await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] [role="alert"]')].some(el=>el.textContent.trim()));
 assert.equal(posts(`/api/pharmacy/proxy/dispenses/${DA}/release-consumption`).length,1);assert.equal(await dialog().count(),1,"a refused second check leaves the drawer open");
 assert.equal(await page.getByRole("heading",{name:"Not allowed"}).count(),0);pass();
 await dialog().getByRole("button",{name:"Close",exact:true}).click();

 // Controlled medicine: no hand over without a witness.
 await rowOf(OB).getByRole("button",{name:"Hand over",exact:true}).click();
 await dialog().getByText("Witness (controlled medicine)",{exact:false}).waitFor();
 await dialog().getByLabel("Received by").selectOption("The patient");
 await dialog().getByLabel("Identity check").locator("option").nth(1).waitFor({state:"attached"});
 await dialog().getByLabel("Identity check").selectOption({index:1});
 await dialog().getByLabel("Instructions explained to the patient").check();
 await dialog().getByRole("button",{name:"Hand over and print label",exact:true}).click();
 assert.match(await alertText(),/the witness/);assert.equal(posts(`/api/pharmacy/proxy/dispenses/${DB}/handover`).length,0,"no hand over without the witness");
 await dialog().getByLabel("Witness staff ID").fill("SYNTHETIC-2");await dialog().getByRole("button",{name:"Hand over and print label",exact:true}).click();
 assert.equal(posts(`/api/pharmacy/proxy/dispenses/${DB}/handover`).length,0,"nor without the witness's own PIN");pass();

 // "Change medicine" (kept pending owner decision, patient safety) opens its own form for this prescription, in the drawer.
 await dialog().getByRole("button",{name:"Close",exact:true}).click();
 state.queue[OA]={status:null,dispense:null};await page.reload();await rowOf(OA).getByText("SYNTHETIC PATIENT A",{exact:false}).waitFor();await rowOf(OA).getByRole("button",{name:"Dispense",exact:true}).click();
 await dialog().getByRole("button",{name:"Change medicine",exact:true}).click();
 await page.getByRole("dialog",{name:/^Change medicine · SYNTHETIC PATIENT A/}).waitFor();
 assert.equal(fixture.calls.filter(c=>c.method==="POST"&&c.path.includes("substitution")).length,0,"opening the flow changes nothing");pass();
 await dialog().getByRole("button",{name:"Close",exact:true}).click();

 // French: the page, the row action and the allergy warning.
 await page.evaluate(()=>window.__lang("fr"));
 await page.getByRole("heading",{name:"File des ordonnances",exact:true}).waitFor();
 await page.getByRole("button",{name:"Prendre l’ordonnance suivante",exact:true}).waitFor();
 await rowOf(OA).getByRole("button",{name:"Dispenser",exact:true}).click();
 await dialog().getByText("Allergique à SYNTHETIC ALLERGEN",{exact:false}).waitFor();pass();

 // 375px phone: the drawer is the full width, its controls are 48px, and the page does not scroll sideways.
 await page.setViewportSize({width:375,height:812});await page.waitForTimeout(100);
 const fit=await fitsPhone(page,'[role="dialog"]');
 assert.deepEqual(fit,{page:true,panel:true,small:[]});pass();
 await dialog().getByRole("button",{name:"Fermer",exact:true}).click();await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>window.__lang("en"));

 // The wrong role, the wrong facility, signed out, the module switched off: refused, and no patient row or action is shown.
 for(const [denial,heading] of [[[403,{error:"role_not_permitted"}],"Not allowed"],[[403,{error:"facility_scope_denied"}],"Not allowed"],[[401,{error:"authentication_required"}],"Signed out"],[[503,{error:"module_not_authorized"}],"Not allowed"]]){
  state.denial=denial;await page.reload();
  await page.getByRole("heading",{name:heading,exact:true}).waitFor();
  assert.equal(await page.getByText("SYNTHETIC PATIENT",{exact:false}).count(),0);assert.equal(await page.getByRole("button",{name:"Dispense",exact:true}).count(),0);pass();
 }
 state.denial=null;
 const storage=await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}));for(const id of [OA,OB,DA,DB,PA,PB])assert.equal(storage.includes(id),false,"no patient record kept in the browser");
 assert.equal(page.url(),ORIGIN+"/","no record in the address");pass();
 fixture.stylesheets.verify();assert.deepEqual(errors,[]);
 const sha=createHash("sha256");for(const file of [source,drawer])sha.update(await readFile(file));
 console.log(JSON.stringify({scope:"synthetic_API_real_React_Chrome_drawn_pharmacy",assertions,commands:fixture.calls.filter(c=>c.method==="POST").length,sourceSHA256:sha.digest("hex"),liveClinicalIntegration:false}));
}finally{await fixture?.close();}
