/* The pharmacy step screens (PharmacyWorkbench: queue, workbench, release review, handover, exceptions) in real React and Chrome, with
 * synthetic same-origin API answers. The pharmacist's one-drawer dispense is proven by pharmacy_drawn_dispense.browser.mjs; these step screens
 * stay in use for substitutions, record pages and the other roles. No live clinical writes or acceptance claim. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {drawnFixture,defer,web,ORIGIN} from "./drawn_browser_fixture.mjs";

const O="11111111-1111-4111-8111-111111111111",D="22222222-2222-4222-8222-222222222222",D2="33333333-3333-4333-8333-333333333333",PATIENT="77777777-7777-4777-8777-777777777777";
const source=web("components/pharmacy/PharmacyWorkbench.tsx");
let assertions=0,readHold=null,listHold=null,postHold=null,denial=0,postFailure=0,status="AUTHORIZED",stopStatus="PENDING",stopAttempts=0;
const pass=()=>{assertions++;};
const quantityOf=id=>id===D?"2":"3";
const dispense=id=>({orderRef:O,dispenseId:id,productCode:"SYNTHETIC_PRODUCT",batchNo:id===D?"SYNTHETIC_BATCH_A":"SYNTHETIC_BATCH_B",quantity:quantityOf(id),unit:"UNIT",status});
const codes=(kind,...list)=>[{configKey:"DEFAULT",kind,status:"ACTIVE",body:{codes:list}}];
const api=async({method,path})=>{
 // The patient record holds the present name; the prescription still carries the older one, which the pages must not show.
 if(path==="/api/registry/proxy/names")return [200,{items:[{patientId:PATIENT,legalName:"SYNTHETIC PATIENT"}]}];
 if(!path.startsWith("/api/pharmacy/proxy/"))return undefined;
 const rel=path.slice("/api/pharmacy/proxy/".length);
 if(denial)return [denial,{error:denial===401?"authentication_required":"role_not_allowed"}];
 if(method==="POST"){
  if(postHold)await postHold.promise;
  if(postFailure)return [postFailure,{error:"synthetic_reply_lost"}];
  if(rel===`exceptions/${O}/resolution`){stopStatus=++stopAttempts===1?"PENDING":"CONFIRMED";return [200,{exceptionId:O,dispenseId:D,status:"RESOLVED",stopConfirmationStatus:stopStatus}];}
  return [200,{dispenseId:D,status:"RESERVED"}];
 }
 if(rel==="queue")return [200,[{orderRef:O,patientRef:PATIENT,patientLabel:"SYNTHETIC OLDER NAME",productCode:"SYNTHETIC_PRODUCT",quantity:"2",unit:"UNIT",priority:"ROUTINE",latestDispenseStatus:"RESERVED",latestDispenseId:D}]];
 if(rel==="dispenses"){if(listHold)await listHold.promise;return [200,[dispense(D),dispense(D2)]];}
 if(rel===`orders/${O}/dispenses`)return [200,[dispense(D)]];
 if(rel===`dispenses/${D}`||rel===`dispenses/${D2}`){const id=rel.split("/")[1],snapshot={...dispense(id),orderVersion:1,tickets:[],decision:[{outcome:"AUTHORIZED"}],stopRequested:false};if(id===D&&readHold)await readHold.promise;return [200,snapshot];}
 if(rel==="config/PREPARATION_CHECKS")return [200,codes("PREPARATION_CHECKS","LABEL_CHECKED")];
 if(rel==="config/RECIPIENT_CHECKS")return [200,codes("RECIPIENT_CHECKS","NAME_AND_BIRTH_DATE")];
 if(rel==="exceptions/sweep-status")return [200,{ran:false}];
 if(rel==="exceptions")return [200,[{exceptionId:O,dispenseId:D,kind:"STOP_REQUESTED",status:"RESOLVED",stopConfirmationStatus:stopStatus}]];
 return [200,[]];
};
const entry=`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {screenIdForHref} from ${JSON.stringify(web("lib/app-shell/workforce-routes.mjs"))};import {PharmacyWorkbench} from ${JSON.stringify(source)};
function Fixture(){const [screen,setScreen]=useState("M13-S01");window.__go=setScreen;window.__follow=()=>{const href=window.__followed.at(-1),id=screenIdForHref(href);if(!id||!id.startsWith("M13-"))throw Error("Not a pharmacy screen: "+href);history.pushState(null,"",href);setScreen(id);};return <PharmacyWorkbench key={screen} screen={screen}/>;}
createRoot(document.getElementById("root")).render(<Fixture/>);`;

let fixture;
try{
 fixture=await drawnFixture({name:"pharmacy-step-screens",entry,api});
 const {page,errors}=fixture;
 const root=()=>page.locator('section[data-testid^="pharmacy-"]');
 const button=name=>page.getByRole("button",{name,exact:true}),link=name=>page.getByRole("link",{name,exact:true});
 // The fixture's links record where they lead; following one opens that pharmacy screen, as the application does.
 // A press that does not reach the link is named here, not taken for the link followed before it.
 const follow=async locator=>{const before=await page.evaluate(()=>window.__followed?.length??0);await locator.click();assert.equal(await page.evaluate(()=>window.__followed?.length??0),before+1,"the press reached the link");await page.evaluate(()=>window.__follow());};
 const go=async id=>{await page.evaluate(screen=>window.__go(screen),id);await page.locator(`section[data-testid="pharmacy-${id}"]`).waitFor();};
 const commands=()=>fixture.posts("/api/pharmacy/proxy/").map(c=>({...c,route:c.path.slice("/api/pharmacy/proxy/".length)}));
 // In-page confirmation: the last button confirms, the one before it cancels.
 const answer=async accept=>{const open=page.locator("dialog[open]");await open.waitFor();const buttons=open.locator("button"),n=await buttons.count();await buttons.nth(accept?n-1:n-2).click();await open.waitFor({state:"detached"}).catch(()=>{});};
 const locked=()=>page.waitForFunction(()=>document.querySelector('section[data-testid^="pharmacy-"] > fieldset')?.disabled===true);
 const unlocked=()=>page.waitForFunction(()=>document.querySelector('section[data-testid^="pharmacy-"] > fieldset')?.disabled===false);
 const closed=()=>page.waitForFunction(()=>!document.querySelector('section[data-testid^="pharmacy-"] fieldset'));

 // The chosen prescription is carried to the workbench in memory, never in the address.
 await page.getByRole("tab",{name:/^To prepare/}).click();await follow(link("Open record: SYNTHETIC PATIENT"));
 await page.waitForFunction(id=>document.querySelector("#pw-order")?.value===id,O);
 assert.equal(await page.locator("#pw-product").inputValue(),"SYNTHETIC_PRODUCT");assert.equal(await page.locator("#pw-qty").inputValue(),"2");assert.equal(new URL(page.url()).search,"");pass();
 // A lost reply keeps the form; the retry carries the same Idempotency-Key and body, and the form is locked while it runs.
 await page.locator("#pw-loc").fill("SYNTHETIC_LOCATION");postFailure=503;await button("Reserve stock").click();
 await page.getByRole("status").filter({hasText:"Action refused"}).waitFor();await unlocked();assert.equal(await page.locator("#pw-loc").inputValue(),"SYNTHETIC_LOCATION");
 // A sign-in that ended keeps the form as well, unsaved, and the retry is still the same request.
 postFailure=401;await button("Reserve stock").click();await page.getByText(/Your sign-in has ended/).first().waitFor();await unlocked();
 assert.equal(await page.locator("#pw-loc").inputValue(),"SYNTHETIC_LOCATION");assert.equal(await page.getByText("Saved.",{exact:true}).count(),0);postFailure=0;
 postHold=defer();await button("Reserve stock").click();await locked();assert.equal(await page.locator("#pw-product").isDisabled(),true);assert.equal(await button("Reserve stock").isDisabled(),true);
 postHold.resolve();postHold=null;await unlocked();
 assert.deepEqual(commands().map(c=>c.route),["dispenses","dispenses","dispenses"]);assert.ok(commands()[0].key);
 for(const retry of commands().slice(1)){assert.equal(commands()[0].key,retry.key,"the retry reuses the Idempotency-Key");assert.deepEqual(commands()[0].body,retry.body);}
 assert.equal(commands()[1].body.orderRef,O);pass();
 const shows=async id=>{await page.waitForFunction(([id,quantity])=>document.querySelector("#ph-id")?.value===id&&document.querySelector("#ph-q")?.value===quantity,[id,quantityOf(id)]);};
 // The dispense follows to the release review and to the handover.
 // The list of dispenses may answer after the chosen dispense: the way on to the handover must not move under the finger then.
 listHold=defer();await follow(link("Review release").first());const onward=link("Continue to handover");await onward.waitFor();assert.equal(await page.locator("#pr-id").inputValue(),D);
 const top=()=>onward.evaluate(a=>Math.round(a.getBoundingClientRect().top+scrollY)),placed=await top();
 listHold.resolve();listHold=null;await page.locator(`#pr-id option[value="${D2}"]`).waitFor({state:"attached"});assert.equal(await top(),placed,"the link stays where it was when the list arrives");pass();
 await follow(link("Continue to handover"));await shows(D);pass();
 // Choosing another dispense asks before what was typed is dropped.
 await page.locator("#ph-r").fill("SYNTHETIC RECIPIENT");await page.locator("#ph-id").selectOption(D2);await answer(false);
 assert.equal(await page.locator("#ph-id").inputValue(),D);assert.equal(await page.locator("#ph-r").inputValue(),"SYNTHETIC RECIPIENT");pass();
 await page.locator("#ph-id").selectOption(D2);await answer(true);await shows(D2);assert.equal(await page.locator("#ph-r").inputValue(),"");
 // An out-of-order read must not restore D under the newly selected D2.
 readHold=defer();const ofD=r=>new URL(r.url()).pathname===`/api/pharmacy/proxy/dispenses/${D}`;
 // The page may drop the read it no longer needs: a dropped read and a late answer both end the wait, and neither may bring D back.
 const lateRead=Promise.race([page.waitForResponse(ofD),page.waitForEvent("requestfailed",ofD)].map(p=>p.catch(()=>null)));
 await page.locator("#ph-id").selectOption(D);await answer(true);await page.waitForFunction(id=>document.querySelector("#ph-id")?.value===id&&!document.querySelector("#ph-r"),D);
 await page.locator("#ph-id").selectOption(D2);await shows(D2);readHold.resolve();readHold=null;await lateRead;await page.waitForTimeout(100);
 assert.equal(await page.locator("#ph-id").inputValue(),D2);assert.equal(await page.locator("#ph-q").inputValue(),"3");assert.equal(await page.locator("#ph-r").inputValue(),"");assert.equal(await page.getByText("SYNTHETIC_BATCH_A",{exact:false}).count(),0);pass();
 // Changing one's mind in the very moment the old form leaves the screen: nothing typed is there any more, so no question may hold up the choice.
 readHold=defer();
 await page.evaluate(id=>{const watch=new MutationObserver(()=>{if(document.querySelector("#ph-r"))return;watch.disconnect();const list=document.querySelector("#ph-id");list.value=id;list.dispatchEvent(new Event("change",{bubbles:true}));window.__switched=true;});watch.observe(document.body,{childList:true,subtree:true});},D2);
 await page.locator("#ph-id").selectOption(D);await answer(true);await page.waitForFunction(()=>window.__switched===true);await shows(D2);
 assert.equal(await page.locator("dialog[open]").count(),0,"no question about a form that is not shown");readHold.resolve();readHold=null;pass();
 // The sign-in ended while a record is read: the page stays open and says so, and a record that was not read is not shown.
 // Another person who takes the screen finds nothing of either record.
 await page.locator("#ph-r").fill("SYNTHETIC RECIPIENT");denial=401;await page.locator("#ph-id").selectOption(D);await answer(true);
 await page.getByText(/Your sign-in has ended/).first().waitFor();assert.equal(await page.locator("#ph-r").count(),0);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent("medicuria:session-reset",{detail:{samePerson:false}})));
 await page.waitForFunction(()=>!document.body.innerText.includes("SYNTHETIC"));assert.equal(await page.locator("#ph-r").count(),0);pass();
 // An unknown release outcome offers only the check of that outcome: no second release and no handover.
 denial=0;status="CONSUME_PENDING";await go("M13-S03");await page.locator("#pr-id").selectOption(D);await button("Check the release outcome").waitFor();
 assert.equal(await button("Confirm the release").count(),0);assert.equal(await link("Continue to handover").count(),0);assert.match(await root().innerText(),/Outcome unknown: do not hand over/);
 await button("Check the release outcome").click();await page.getByText("Saved.",{exact:true}).waitFor();assert.equal(commands().at(-1).route,`dispenses/${D}/status-lookup`);assert.equal(commands().some(c=>c.route.endsWith("/release-consumption")),false);pass();
 // The wrong role: nothing of the record stays.
 denial=403;await page.locator("#pr-id").selectOption(D2);await closed();assert.equal(await page.getByText("SYNTHETIC",{exact:false}).count(),0);pass();
 // A stop that the prescriber's service has not confirmed is retried until it is, without a new outcome.
 denial=0;status="AUTHORIZED";await go("M13-S05");
 await page.getByRole("cell",{name:"Stop confirmation pending",exact:true}).waitFor();await button("Select").click();
 assert.equal(await button("Submit reconciled outcome").isDisabled(),true);await button("Retry stop confirmation").click();
 await page.getByRole("status").filter({hasText:"Stop confirmation pending"}).waitFor();await page.locator("dialog[open]").waitFor({state:"detached"});assert.equal(stopAttempts,1);pass();
 // The list is read again in the new language; choose only once that answer is on the page.
 const again=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/pharmacy/proxy/exceptions");
 await root().locator("select").first().selectOption("fr");await (await again).finished();await page.waitForTimeout(150);await page.getByRole("cell",{name:"Confirmation de l’arrêt en attente",exact:true}).waitFor();
 await button("Sélectionner").click();await button("Réessayer la confirmation de l’arrêt").click();
 await page.getByRole("cell",{name:"Arrêt confirmé",exact:true}).waitFor();
 assert.equal(stopAttempts,2);assert.equal(commands().slice(-2).every(c=>c.route===`exceptions/${O}/resolution`),true);pass();
 // French stays for the next screen, and the queue never scrolls sideways.
 await go("M13-S01");await page.getByRole("heading",{name:"File de dispensation",exact:true}).waitFor();await page.getByRole("tab",{name:/^À préparer/}).click();await page.getByText("SYNTHETIC PATIENT",{exact:true}).first().waitFor();pass();
 for(const width of [320,768,1024,1440]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,width+" px: no sideways scroll");pass();}
 const storage=await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}));for(const id of [O,D,D2])assert.equal(storage.includes(id),false,"no record kept in the browser");
 assert.ok(page.url().startsWith(ORIGIN));fixture.stylesheets.verify();assert.deepEqual(errors,[]);
 console.log(JSON.stringify({scope:"synthetic_API_fixture_real_React_Chrome_no_clinical_DB",assertions,syntheticPOSTs:commands().length,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveClinicalIntegration:false}));
}finally{await fixture?.close();}
