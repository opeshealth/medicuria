/* The pharmacy step screens (PharmacyWorkbench) keep every draft and every late answer on the prescription or dispense it belongs to, in real
 * React StrictMode and Chrome with synthetic same-origin API answers. The pharmacist's drawer has its own proof in
 * pharmacy_drawn_queue_context.browser.mjs. No live clinical writes or acceptance claim. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {actOn,drawnFixture,defer,web} from "./drawn_browser_fixture.mjs";

const O="a1111111-1111-4111-8111-111111111111",O2="44444444-4444-4444-8444-444444444444",D="b2222222-2222-4222-8222-222222222222",D2="33333333-3333-4333-8333-333333333333";
const S1="55555555-5555-4555-8555-555555555555",S2="66666666-6666-4666-8666-666666666666",PA="77777777-7777-4777-8777-777777777777",PB="88888888-8888-4888-8888-888888888888";
const source=web("components/pharmacy/PharmacyWorkbench.tsx");
let assertions=0,readHold=null,heldOrder="",denial=0,wrongScope=false;const pass=()=>{assertions++;};
const first=id=>id===O||id===D;
const dispense=id=>({orderRef:first(id)?O:O2,dispenseId:id,productCode:first(id)?"DISPENSE_A":"DISPENSE_B",batchNo:first(id)?"BATCH_A":"BATCH_B",quantity:first(id)?"2":"5",unit:"UNIT",status:first(id)?"AUTHORIZED":"RESERVED"});
const codes=(...list)=>[{configKey:"DEFAULT",status:"ACTIVE",body:{codes:list}}];
const api=async({method,path})=>{
 // The patient record holds the present names; the prescriptions still carry older ones, which the pages must not show.
 if(path==="/api/registry/proxy/names")return [200,{items:[{patientId:PA,legalName:"SYNTHETIC A"},{patientId:PB,legalName:"SYNTHETIC B"}]}];
 if(!path.startsWith("/api/pharmacy/proxy/"))return undefined;
 const rel=path.slice("/api/pharmacy/proxy/".length);
 if(denial)return [denial,{error:denial===401?"authentication_required":denial===403?"role_not_allowed":"order_not_found"}];
 if(method==="POST")return [200,{dispenseId:D,status:"RESERVED"}];
 if(rel==="queue")return [200,[O,O2].map(orderRef=>({orderRef,patientRef:first(orderRef)?PA:PB,patientLabel:"SYNTHETIC OLDER NAME "+(first(orderRef)?"A":"B"),productCode:"PRODUCT_"+(first(orderRef)?"A":"B"),quantity:first(orderRef)?"2":"5",unit:"UNIT",priority:"ROUTINE",latestDispenseStatus:"RESERVED"}))];
 if(rel==="stock")return [200,["PRODUCT_A","PRODUCT_B","PRODUCT_C"].map((productCode,i)=>({batchId:S1,productCode,batchNo:"STOCK_"+i,expiryDate:"2099-01-31",available:"10",status:"ACTIVE",locationCode:"SYNTHETIC_LOCATION"}))];
 if(rel==="dispenses")return [200,[dispense(D),dispense(D2)]];
 const list=/^orders\/([0-9a-f-]+)\/(dispenses|substitutions)$/.exec(rel);
 if(list&&list[2]==="substitutions")return [200,list[1]===O?[{orderRef:O,substitutionId:S1,status:"APPROVED",substituteProductCode:"PRODUCT_C",reason:"SYNTHETIC"},{orderRef:O,substitutionId:S2,status:"PROPOSED",substituteProductCode:"PRODUCT_C",reason:"SYNTHETIC"}]:[]];
 if(list){if(heldOrder===list[1]&&readHold)await readHold.promise;const own=list[1]===O?D:D2,other=own===D?D2:D;return [200,[dispense(wrongScope?other:own)]];}
 if(rel===`dispenses/${D}`||rel===`dispenses/${D2}`)return [200,{...dispense(rel.split("/")[1]),orderVersion:1,tickets:[],decision:[{outcome:"AUTHORIZED"}],stopRequested:false}];
 if(rel==="config/PREPARATION_CHECKS")return [200,codes("LABEL_CHECKED")];
 if(rel==="config/RECIPIENT_CHECKS")return [200,codes("NAME_AND_BIRTH_DATE")];
 if(rel==="exceptions/sweep-status")return [200,{ran:false}];
 if(rel==="exceptions")return [200,[{exceptionId:O,dispenseId:D,kind:"SYNTHETIC_A",status:"OPEN"},{exceptionId:O2,dispenseId:D2,kind:"SYNTHETIC_B",status:"OPEN"}]];
 return [200,[]];
};
const entry=`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {screenIdForHref} from ${JSON.stringify(web("lib/app-shell/workforce-routes.mjs"))};import {PharmacyWorkbench} from ${JSON.stringify(source)};
window.__orderLoads={};window.__dispenseLoads={};window.__captureOrderLoad=(id,load)=>{window.__orderLoads[id]=load;};window.__captureDispenseLoad=(id,load)=>{window.__dispenseLoads[id]=load;};
function Fixture(){const [screen,setScreen]=useState("M13-S01");window.__go=setScreen;window.__follow=()=>{const href=window.__followed.at(-1),id=screenIdForHref(href);if(!id||!id.startsWith("M13-"))throw Error("Not a pharmacy screen: "+href);history.pushState(null,"",href);setScreen(id);};return <PharmacyWorkbench key={screen} screen={screen}/>;}
createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`;
// The two reads are captured as a page holds them, so that a call kept from an earlier record can be made again later.
const watch=[{file:"PharmacyWorkbench.tsx",from:" const reserve=()=>{",to:" (globalThis as any).__captureOrderLoad?.(f.order,load); const reserve=()=>{"},
 {file:"PharmacyWorkbench.tsx",from:" return {id:id.toLowerCase(),setId,d,load};",to:" (globalThis as any).__captureDispenseLoad?.(id,load); return {id:id.toLowerCase(),setId,d,load};"}];

let fixture;
try{
 fixture=await drawnFixture({name:"pharmacy-step-context",entry,api,watch});
 const {page,errors}=fixture;
 const review=()=>page.getByRole("link",{name:"Review release",exact:true});
 const row=text=>page.getByRole("cell",{name:text,exact:true});
 const order=()=>page.locator("#pw-order");
 const go=async id=>{await page.evaluate(screen=>window.__go(screen),id);await page.locator(`section[data-testid="pharmacy-${id}"]`).waitFor();};
 const readOf=order=>`/api/pharmacy/proxy/orders/${order}/dispenses`;
 const started=order=>page.waitForRequest(request=>new URL(request.url()).pathname===readOf(order)),complete=order=>page.waitForResponse(response=>new URL(response.url()).pathname===readOf(order));
 const paint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const settle=async response=>{await response.finished();await paint();};
 const answer=async accept=>{const open=page.locator("dialog[open]");await open.waitFor();const buttons=open.locator("button"),n=await buttons.count();await buttons.nth(accept?n-1:n-2).click();await open.waitFor({state:"detached"}).catch(()=>{});};
 const queue=async()=>{await go("M13-S01");await page.getByRole("tab",{name:/^To prepare/}).click();};
 const take=async name=>{await page.getByRole("link",{name:"Open record: SYNTHETIC "+name,exact:true}).click();await page.evaluate(()=>window.__follow());};
 const open=async name=>{await take(name);await row("DISPENSE_"+name).waitFor();};
 /** Chooses another prescription while its read is held, checks the page at that moment, then lets the read answer. */
 const release=async order=>{const done=complete(order);readHold.resolve();readHold=null;heldOrder="";await settle(await done);};
 const hold=order=>{readHold=defer();heldOrder=order;};

 await queue();await open("A");assert.equal(await order().inputValue(),O);assert.equal(await review().count(),1);pass();
 // Order-bound drafts must not become a different prescription's payload.
 await page.locator("#pw-sub option").nth(1).waitFor({state:"attached"});
 await page.locator("#pw-product").selectOption("PRODUCT_C");await page.locator("#pw-qty").fill("7");await page.locator("#pw-unit").fill("DRAFT_UNIT_A");await page.locator("#pw-loc").fill("DRAFT_LOCATION_A");
 await page.locator("#pw-sub").selectOption(S1);await page.locator("#pw-subp").selectOption("PRODUCT_C");await page.locator("#pw-subr").fill("DRAFT_REASON_A");await page.locator("#pw-subi").selectOption(S2);await page.locator("#pw-disp").selectOption(D);
 const check=page.locator("fieldset",{has:page.locator("legend",{hasText:"Preparation checks"})}).last().locator('input[type="checkbox"]').first();await check.check();
 // Choosing another prescription at once removes the previously verified record links and every value typed for it.
 hold(O2);const waiting=started(O2);await order().selectOption(O2);await waiting;
 assert.equal(await review().count(),0,"A dispense remains actionable under prescription B");assert.equal(await row("DISPENSE_A").count(),0);
 const now=async()=>Object.fromEntries(await Promise.all(["product","qty","unit","loc","sub","subp","subr","subi","disp"].map(async id=>[id,await page.locator("#pw-"+id).inputValue()])));
 assert.deepEqual(await now(),{product:"PRODUCT_B",qty:"5",unit:"UNIT",loc:"",sub:"",subp:"",subr:"",subi:"",disp:""},"prescription B starts from what was prescribed on B");assert.equal(await check.isChecked(),false);pass();
 await release(O2);await row("DISPENSE_B").waitFor();assert.equal(await review().count(),1);pass();
 await page.evaluate(id=>window.__orderLoads[id](),O);await paint();assert.equal(await row("DISPENSE_B").count(),1);pass();
 // A delayed A read must never replace a newer matched B read.
 hold(O);const startA=started(O);await order().selectOption(O);await startA;await actOn(order(),list=>list.selectOption(O2));await row("DISPENSE_B").waitFor();await release(O);
 assert.equal(await row("DISPENSE_A").count(),0);assert.equal(await row("DISPENSE_B").count(),1);pass();
 // An obsolete callback must not invalidate the current B request's ticket.
 await order().selectOption(O);await row("DISPENSE_A").waitFor();hold(O2);const pendingB=started(O2);await order().selectOption(O2);await pendingB;await page.evaluate(id=>window.__orderLoads[id](),O);await release(O2);await row("DISPENSE_B").waitFor();pass();
 // Clearing the choice while a request is pending also invalidates its result.
 hold(O);const pending=started(O);await order().selectOption(O);await pending;await order().selectOption("");await release(O);assert.equal(await review().count(),0);assert.equal(await row("DISPENSE_A").count(),0);pass();
 // A list that belongs to another prescription is refused.
 wrongScope=true;const wrong=complete(O2);await order().selectOption(O2);await settle(await wrong);await page.getByRole("status").filter({hasText:"Check the entered values."}).waitFor();assert.equal(await review().count(),0);assert.equal(await row("DISPENSE_A").count(),0);assert.equal(await row("DISPENSE_B").count(),0);wrongScope=false;pass();
 for(const code of [401,403,404]){
  await queue();await open("A");denial=code;const refused=page.waitForResponse(response=>response.status()===code&&new URL(response.url()).pathname===readOf(O2));
  await order().selectOption(O2);await settle(await refused);assert.equal(await review().count(),0);assert.equal(await row("DISPENSE_A").count(),0);
  // A sign-in that ended leaves the form open for the same person and says so; another person who takes the screen finds none of it. A refused role loses the form.
  if(code===401){
   await page.getByText(/Your sign-in has ended/).first().waitFor();assert.equal(await order().inputValue(),O2);
   await page.locator("#pw-loc").fill("DRAFT_OF_THE_FIRST_PERSON");
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent("medicuria:session-reset",{detail:{samePerson:false}})));
  }
  if(code!==404)await page.waitForFunction(()=>!document.querySelector("#pw-order")||!document.querySelector("#pw-order").value);
  if(code!==404){assert.doesNotMatch(await page.locator("body").innerText(),/SYNTHETIC (?:OLDER NAME )?[AB]/,"nothing of the prescription stays");assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll("input,select,textarea")).some(field=>/DRAFT_|PRODUCT_/.test(field.value))),false,"nothing of the form stays");}
  denial=0;pass();
 }
 // Leaving while the read runs: its answer never reaches the next prescription.
 await queue();hold(O);const leaving=started(O);await take("A");await leaving;await queue();await release(O);await open("B");assert.equal(await row("DISPENSE_A").count(),0);assert.equal(await order().inputValue(),O2);pass();
 // A callback captured for dispense A must not move detail A under visible B.
 const detail=text=>page.locator("dl").getByText(text,{exact:false});
 await go("M13-S03");await page.locator("#pr-id").selectOption(D);await detail("BATCH_A").waitFor();await page.locator("#pr-id").selectOption(D2);await detail("BATCH_B").waitFor();
 await page.evaluate(id=>window.__dispenseLoads[id](),D);await paint();assert.equal(await detail("BATCH_A").count(),0,"captured A load displayed A under B");assert.equal(await detail("BATCH_B").count(),1);pass();
 // Handover controls and draft values stay on one dispense; changing it asks first.
 const handover=()=>page.getByRole("button",{name:"Confirm physical handover",exact:true});
 await go("M13-S04");await page.locator("#ph-id").selectOption(D);await page.locator("#ph-r").fill("DRAFT_RECIPIENT_A");await page.locator("#ph-c").selectOption("NAME_AND_BIRTH_DATE");await page.locator("#ph-q").fill("1");await page.locator("#ph-a").check();
 await page.locator("#ph-id").selectOption(D2);await answer(false);assert.equal(await page.locator("#ph-id").inputValue(),D);assert.equal(await page.locator("#ph-r").inputValue(),"DRAFT_RECIPIENT_A");assert.equal(await page.locator("#ph-q").inputValue(),"1");assert.equal(await page.locator("#ph-a").isChecked(),true);pass();
 await page.locator("#ph-id").selectOption(D2);await answer(true);await page.waitForFunction(id=>document.querySelector("#ph-id")?.value===id&&document.querySelector("#ph-q")?.value==="5",D2);
 assert.equal(await page.locator("#ph-r").inputValue(),"");assert.equal(await page.locator("#ph-c").inputValue(),"");assert.equal(await page.locator("#ph-a").isChecked(),false);assert.equal(await handover().isDisabled(),true);
 await page.evaluate(id=>window.__dispenseLoads[id](),D);await paint();assert.equal(await handover().isDisabled(),true);assert.equal(await page.locator("#ph-q").inputValue(),"5");pass();
 // The discrepancy evidence is bound to its dispense, and an exception's evidence to that exception.
 await go("M13-S05");await page.locator("#pe-d").selectOption(D);await page.locator("#pe-e").fill("DRAFT_EVIDENCE_A");await page.locator("#pe-d").selectOption(D2);assert.equal(await page.locator("#pe-e").inputValue(),"","exception evidence crossed dispensing context");pass();
 const pick=index=>page.getByRole("button",{name:"Select",exact:true}).nth(index).click();
 await pick(0);await page.locator("dialog[open] #pe-e").fill("DRAFT_EXCEPTION_A");await page.locator("dialog[open]").getByRole("button",{name:"Close",exact:true}).click();await page.locator("dialog[open]").waitFor({state:"detached"});
 await pick(1);assert.equal(await page.locator("dialog[open] #pe-e").inputValue(),"");pass();
 assert.equal(fixture.posts("/api/pharmacy/proxy/").length,0);assert.deepEqual(errors,[]);fixture.stylesheets.verify();
 const storage=await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}));for(const id of [O,O2,D,D2]){assert.equal(storage.includes(id),false);assert.equal(page.url().includes(id),false);}pass();
 console.log(JSON.stringify({scope:"controlled_synthetic_API_real_React_StrictMode_Chrome_queue_context",assertionGroups:assertions,clinicalWrites:0,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveClinicalIntegration:false}));
}finally{await fixture?.close();}
