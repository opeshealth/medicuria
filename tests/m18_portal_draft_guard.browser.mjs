/* The patient portal keeps unsent work: the real PatientPortal in React StrictMode and Chrome with synthetic same-origin API answers. Forms open
 * in a dialog in front of the page; every way out (menu, another person, Back, a link of the page) asks before typed text is lost, a command in
 * flight cannot be sent twice, and nothing of one person is shown for another. No live patient integration. */
import assert from "node:assert/strict";
import {actOn,drawnFixture,defer,web} from "./drawn_browser_fixture.mjs";

const SUBJECT="22222222-2222-4222-8222-222222222222",THREAD="11111111-1111-4111-8111-111111111111",OTHER="33333333-3333-4333-8333-333333333333",RELEASE="44444444-4444-4444-8444-444444444444";
const BASE="/api/patient-portal/patient/";
let assertions=0,hold=null,deny=false,slotsHold=null,slotResultHold=null,readDeny=0,postFailure=0,slotRows=[];const pass=()=>{assertions++;};
const api=async({method,path})=>{
 if(!path.startsWith(BASE))return undefined;
 const rel=path.slice(BASE.length);
 if(rel==="appointments/slots"){
  if(slotsHold){await slotsHold.promise;return [403,{error:"synthetic_scope_lost"}];}
  if(slotResultHold)await slotResultHold.promise;
 }
 if(method==="POST"){if(hold)await hold.promise;return deny?[403,{error:"synthetic_scope_lost"}]:postFailure?[postFailure,{error:"portal_unavailable"}]:[200,{status:"RECORDED"}];}
 if(readDeny)return [readDeny,{error:"synthetic_identity_lost"}];
 if(rel==="time-zone")return [200,{configured:false}];
 if(rel==="home")return [200,{subject:null,sections:{},proxySubjects:[{patientId:SUBJECT,displayName:"SYNTHETIC PERSON"}]}];
 if(rel==="appointments/services"||rel==="threads/teams")return [200,["CARE"]];
 if(rel==="appointments/slots")return [200,slotRows];
 if(rel==="threads")return [200,[THREAD,OTHER].map((id,i)=>({id,teamCode:"CARE",subjectLine:"Synthetic conversation "+i,status:"OPEN",version:1,unread:1,lastMessageAt:"2026-11-29T00:00:00Z"}))];
 if(/^threads\/[a-f0-9-]+\/files$/.test(rel))return [200,{documents:[],storeReady:true}];
 if(/^threads\/[a-f0-9-]+$/.test(rel))return [200,{id:rel.split("/")[1],teamCode:"CARE",subjectLine:"Synthetic conversation",status:"OPEN",messages:[]}];
 if(rel==="preferences")return [200,{subject:SUBJECT,preferences:{languageCode:"en",channels:[],privacyFlags:[],version:1}}];
 if(rel==="record")return [200,{items:[{releaseId:RELEASE,resourceRef:"SYNTHETIC-TARGET",releasedAt:"2026-11-29T00:00:00Z",category:"LAB_RESULT",title:"SYNTHETIC RESULT"}]}];
 if(rel==="record-copies")return [200,{available:true,requests:[]}];
 return [200,[]];
};
const entry=`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {PatientPortal} from ${JSON.stringify(web("components/patient-portal/PatientPortal.tsx"))};
function Fixture(){const [config,setConfig]=useState({screen:"S03",key:0});window.__reset=screen=>setConfig(value=>({screen,key:value.key+1}));return <><a id="outside" href="/outside">Outside portal</a><PatientPortal key={config.key} initial={config.screen}/></>;}
createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`;

let fixture;
try{
 fixture=await drawnFixture({name:"portal-draft-guards",entry,api});
 const {page,errors}=fixture;
 const commands=()=>fixture.posts(BASE);
 const screen=id=>page.locator(`header[data-module="M18"][data-screen="${id}"]`).waitFor();
 const menu=name=>page.locator("#side").getByRole("button",{name,exact:true});
 const form=()=>page.locator("dialog[open] form.cx-form");
 // A form field by the word in front of it. A date is typed into the browser's own date box, which holds the value.
 const field=(name,control="input,select,textarea")=>form().locator("label").filter({has:page.locator("span",{hasText:new RegExp("^"+name+"( \\*)?$")})}).locator(control).first();
 const submit=name=>form().getByRole("button",{name,exact:true});
 // A press that reaches a control behind the open form, as a keyboard shortcut or an assistive tool can make it.
 const press=locator=>locator.evaluate(element=>element.click());
 const questions=[];
 /** The question before unsent work is lost, in front of everything else. */
 const question=()=>page.locator("dialog[open]").filter({has:page.getByRole("heading",{name:/^(Unsent changes|Modifications non envoyées)$/})});
 const leave=async discard=>{const q=question();await q.waitFor();questions.push(await q.innerText());await q.getByRole("button",{name:discard?/^(Leave and discard|Quitter sans envoyer)$/:/^(Keep editing|Continuer la saisie)$/}).last().click();await q.waitFor({state:"detached"});};
 const noQuestion=async()=>{await page.waitForTimeout(150);assert.equal(await question().count(),0,"no question is asked");};
 const person=name=>page.locator("#main").getByRole("button",{name,exact:true});
 // A slot result must belong to this press. Hold its response until React has committed the new loading state, rather than accepting the
 // previous result's page.
 const isSlotRequest=request=>request.method()==="GET"&&new URL(request.url()).pathname===BASE+"appointments/slots";
 const found=()=>form().locator('[role="group"][aria-labelledby="pp-slots"]');
 const checkSlots=async name=>{
  const gate=defer();slotResultHold=gate;
  const requested=page.waitForRequest(isSlotRequest),responded=page.waitForResponse(response=>isSlotRequest(response.request()));requested.catch(()=>{});responded.catch(()=>{});
  const loading=found().getByRole("status").filter({hasText:/^(Loading|Chargement)$/});
  try{
   await submit(name).click();await requested;await loading.waitFor();gate.resolve();
   const response=await responded;assert.equal(response.status(),200);await response.finished();await loading.waitFor({state:"hidden"});
  }finally{gate.resolve();slotResultHold=null;}
 };
 const askSlot=async lang=>{
  const ask=page.locator("#main").getByRole("button",{name:lang==="fr"?"Demander un créneau":"Ask for a slot",exact:true});
  await actOn(ask,button=>button.click());
  await field("Service").selectOption("CARE");await field(lang==="fr"?"Jour":"Day",'input[type="date"]').fill("2026-12-01");
  await field(lang==="fr"?"Heure":"Time").fill("09:00");await field(lang==="fr"?"Heure au plus tard":"Latest time").fill("11:00");
 };
 const unsupported="The hospital sent a time that cannot be shown here.";

 // 1. Free times: only the two time fields of an answer are ever shown, and an answer that cannot be read says so.
 await screen("S03");await askSlot("en");await checkSlots("Check available slots");await page.getByText("No free time was found for these dates. Try other dates.",{exact:true}).waitFor();pass();
 slotRows=[{resourceId:THREAD,startsAt:"2026-12-01T09:00:00+01:00",endsAt:"2026-12-01T10:00:00+01:00",unrecognized:"PRIVATE-UNRENDERED"}];await checkSlots("Check available slots");await found().locator("time").first().waitFor();
 assert.equal(await found().locator("time").count(),2);assert.equal(await found().locator("time").first().getAttribute("datetime"),slotRows[0].startsAt);assert.match(await found().locator("time").first().innerText(),/08:00.*UTC/);assert.doesNotMatch(await page.locator("body").innerText(),/PRIVATE-UNRENDERED|resourceId|startsAt/);pass();
 slotRows=[{starts_at:"2026-12-01T09:00:00Z",ends_at:"2026-12-01T10:00:00Z"},{foo:"PRIVATE-UNKNOWN"},{startsAt:"2026-02-30T09:00:00Z",endsAt:"2026-02-30T10:00:00Z"}];await checkSlots("Check available slots");
 assert.equal(await found().locator("time").count(),2);assert.equal(await found().getByText(unsupported,{exact:true}).count(),2);assert.doesNotMatch(await page.locator("body").innerText(),/PRIVATE-UNKNOWN/);pass();
 slotRows={unexpected:true};await checkSlots("Check available slots");assert.equal(await found().locator("time").count(),0);assert.equal(await found().getByText(unsupported,{exact:true}).count(),1);pass();
 // 2. Leaving by the menu, by choosing another person or by a link of the page asks first; staying keeps the form.
 await press(menu("Messages to the care team"));await leave(false);await screen("S03");assert.equal(await field("Service").inputValue(),"CARE");pass();
 await press(person("SYNTHETIC PERSON"));await leave(false);assert.equal(await person("myself").getAttribute("aria-pressed"),"true");assert.equal(await field("Service").inputValue(),"CARE");pass();
 await press(page.locator("#outside"));await leave(false);assert.notEqual(new URL(page.url()).pathname,"/outside");assert.equal(await field("Service").inputValue(),"CARE");pass();
 // Closing the form itself asks too.
 await page.keyboard.press("Escape");await page.locator("dialog[open]").getByRole("button",{name:"Keep editing",exact:true}).click();assert.equal(await field("Service").inputValue(),"CARE");pass();
 // 3. The language changes the words, not the draft.
 await page.getByLabel("Language",{exact:true}).selectOption("fr");await submit("Voir les créneaux libres").waitFor();assert.equal(await field("Service").inputValue(),"CARE");assert.equal(await field("Heure").inputValue(),"09:00");
 await found().getByText("L’hôpital a envoyé un horaire qui ne peut pas être affiché ici.",{exact:true}).waitFor();await press(menu("Messages"));await leave(false);assert.match(questions.at(-1),/perdre ce que vous n’avez pas envoyé/);await screen("S03");pass();
 slotRows=[{resourceId:THREAD,startsAt:"2026-12-01T09:00:00Z",endsAt:"2026-12-01T10:00:00Z"}];await checkSlots("Voir les créneaux libres");assert.match(await found().innerText(),/Début[\s\S]*Fin/);assert.equal(await found().locator("time").count(),2);pass();
 // 4. Leaving after the question; a message is written for the person chosen, and another person never sees it.
 await press(menu("Messages"));await leave(true);await screen("S05");
 const write=async text=>{await page.locator("#main").getByRole("button",{name:"Écrire",exact:true}).click();await field("À").selectOption("CARE");await field("Objet").fill("SYNTHETIC SUBJECT");await field("Message").fill(text);};
 await write("SYNTHETIC UNSENT BODY");await press(person("SYNTHETIC PERSON"));await leave(false);await screen("S05");assert.equal(await field("Message").inputValue(),"SYNTHETIC UNSENT BODY");pass();
 await press(person("SYNTHETIC PERSON"));await leave(true);await screen("S01");assert.equal(await person("SYNTHETIC PERSON").getAttribute("aria-pressed"),"true");assert.equal(await page.locator("dialog[open]").count(),0);
 await menu("Messages").click();await screen("S05");await page.locator("#main").getByRole("button",{name:"Écrire",exact:true}).click();assert.equal(await field("Message").inputValue(),"");assert.equal(await field("Objet").inputValue(),"");await page.keyboard.press("Escape");await page.locator("dialog[open]").waitFor({state:"detached"});pass();
 // 5. While a message is being sent the form and the menu are locked, a second send does nothing, and links are held.
 await write("SYNTHETIC TO SEND");hold=defer();await submit("Enregistrer").click();await page.waitForFunction(()=>document.querySelector("#side button").disabled);
 assert.equal(await field("Message").isDisabled(),true);assert.equal(await submit("Enregistrer").isDisabled(),true);assert.equal(await person("moi-même").isDisabled(),true);
 await form().evaluate(element=>element.requestSubmit());await press(page.locator("#outside"));await noQuestion();assert.notEqual(new URL(page.url()).pathname,"/outside");pass();
 hold.resolve();hold=null;await page.locator("dialog[open]").waitFor({state:"detached"});await page.locator("#main").getByRole("status").filter({hasText:"Terminé."}).waitFor();
 assert.equal(commands().length,1);assert.deepEqual(commands()[0].body,{subject:SUBJECT,teamCode:"CARE",subjectLine:"SYNTHETIC SUBJECT",body:"SYNTHETIC TO SEND",attachmentRefs:[]});pass();
 // 6. A reply stays with its conversation.
 const openThread=async index=>{await page.locator("#main table.list-rows tbody tr").nth(index).getByRole("button",{name:"Ouvrir",exact:true}).click();await page.locator("#main").getByRole("button",{name:"Marquer comme lu",exact:true}).waitFor();};
 const reply=()=>page.locator("#main").getByRole("button",{name:"Répondre",exact:true}).click();
 await openThread(0);const read=page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname.endsWith("/read"));await page.locator("#main").getByRole("button",{name:"Marquer comme lu",exact:true}).click();await (await read).finished();assert.equal(commands().at(-1).path,BASE+"threads/"+THREAD+"/read");
 await reply();await field("Motif ou note").fill("SYNTHETIC UNSENT REPLY");postFailure=503;await submit("Répondre").click();await page.locator("dialog[open]").getByRole("alert").filter({hasText:"Nous ne savons pas encore si"}).waitFor();postFailure=0;
 assert.equal(await field("Motif ou note").inputValue(),"SYNTHETIC UNSENT REPLY");await press(menu("Mon travail"));await leave(false);assert.equal(await field("Motif ou note").inputValue(),"SYNTHETIC UNSENT REPLY");pass();
 await page.keyboard.press("Escape");await page.locator("dialog[open]").getByRole("button",{name:"Abandonner les modifications",exact:true}).click();await page.locator("dialog[open]").waitFor({state:"detached"});
 await page.locator("#main .crumb button").click();await openThread(1);await reply();assert.equal(await field("Motif ou note").inputValue(),"","a reply never moves to another conversation");
 await field("Motif ou note").fill("SYNTHETIC SECOND REPLY");await submit("Répondre").click();await page.locator("dialog[open]").waitFor({state:"detached"});assert.equal(commands().at(-1).path,BASE+"threads/"+OTHER+"/messages");assert.equal(commands().at(-1).body.body,"SYNTHETIC SECOND REPLY");pass();
 const forbidden="Vous n'avez pas accès à cette information.",signin="Votre identité de patient n'a pas pu être vérifiée ; rien n'est affiché. Reconnectez-vous ou contactez l'hôpital.";
 const refused=async notice=>{await page.locator("#main").getByText(notice,{exact:true}).waitFor();assert.equal(await page.locator("dialog[open]").count(),0);assert.equal(await page.locator("textarea").count(),0);assert.doesNotMatch(await page.locator("body").innerText(),/SYNTHETIC-STATEMENT|synthetic_|portal_unavailable/);};
 // Access lost while writing for another person: the text, the record and the person acted for are gone.
 await reply();await field("Motif ou note").fill("SYNTHETIC-STATEMENT");deny=true;await submit("Répondre").click();await refused(forbidden);assert.equal(await person("moi-même").getAttribute("aria-pressed"),"true","the person acted for is dropped");
 deny=false;await page.locator("#main").getByRole("button",{name:"Actualiser",exact:true}).click();await page.locator("#main").getByRole("button",{name:"Écrire",exact:true}).waitFor();pass();
 // 7. A correction names an item of the record; it survives a cancelled departure and disappears when access is lost.
 const correct=async()=>{await page.locator("#main").getByRole("button",{name:"Demander",exact:true}).click();await field("Demande").selectOption("CORRECT");};
 const fillCorrection=async()=>{await correct();await field("Élément du dossier").selectOption("SYNTHETIC-TARGET");await field("Nouvelle valeur").fill("SYNTHETIC-STATEMENT");};
 await menu("Préférences").click();await screen("S09");await fillCorrection();await press(menu("Mon travail"));await leave(false);await screen("S09");assert.equal(await field("Nouvelle valeur").inputValue(),"SYNTHETIC-STATEMENT");pass();
 deny=true;await submit("Enregistrer").click();await refused(forbidden);pass();
 deny=false;await page.locator("#main").getByRole("button",{name:"Actualiser",exact:true}).click();await correct();assert.equal(await field("Nouvelle valeur").inputValue(),"");await page.keyboard.press("Escape");await page.locator("dialog[open]").waitFor({state:"detached"});pass();
 // 8. The browser's Back asks too; after leaving, a late answer for the screen left behind does not touch the new draft.
 await menu("Messages").click();await screen("S05");await write("SYNTHETIC BACK DRAFT");await page.evaluate(()=>history.back());await leave(false);await screen("S05");assert.equal(await field("Message").inputValue(),"SYNTHETIC BACK DRAFT");pass();
 await page.evaluate(()=>history.back());await leave(true);await screen("S09");assert.equal(await page.locator("dialog[open]").count(),0);pass();
 await menu("Prendre rendez-vous").click();await screen("S03");await askSlot("fr");slotsHold=defer();
 const staleRequest=page.waitForRequest(isSlotRequest),staleResponse=page.waitForResponse(response=>isSlotRequest(response.request()));await submit("Voir les créneaux libres").click();await staleRequest;
 await press(menu("Messages"));await leave(true);await screen("S05");await write("SYNTHETIC NEWER DRAFT");slotsHold.resolve();const stale=await staleResponse;assert.equal(stale.status(),403);await stale.finished();slotsHold=null;await page.waitForTimeout(80);
 assert.equal(await field("Message").inputValue(),"SYNTHETIC NEWER DRAFT");assert.equal(await page.getByText(forbidden,{exact:true}).count(),0);pass();
 // 9. A failed send keeps the text; sending it again is the same command, so the hospital records one message.
 const before=commands().length;postFailure=503;await submit("Enregistrer").click();await page.locator("dialog[open]").getByRole("alert").filter({hasText:"Nous ne savons pas encore si"}).waitFor();
 assert.equal(await field("Message").inputValue(),"SYNTHETIC NEWER DRAFT");assert.equal(await menu("Mon travail").isDisabled(),false);
 postFailure=0;await submit("Enregistrer").click();await page.locator("dialog[open]").waitFor({state:"detached"});const [failed,again]=commands().slice(before);assert.equal(commands().length,before+2);assert.ok(failed.key);assert.equal(failed.key,again.key,"the retry reuses the Idempotency-Key");assert.deepEqual(failed.body,again.body);assert.equal(again.body.subject,null);pass();
 assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(key=>key!=="synq_lang")),[]);assert.ok(!page.url().includes(SUBJECT));pass();
 // 10. An identity that is no longer valid closes the portal, on a read and on a command.
 readDeny=401;await page.evaluate(()=>window.__reset("S09"));await refused(signin);pass();
 readDeny=0;for(const status of [401,404]){
  postFailure=0;await page.locator("#main").getByRole("button",{name:"Actualiser",exact:true}).click();await fillCorrection();postFailure=status;await submit("Enregistrer").click();await refused(status===401?signin:forbidden);pass();
 }
 assert.deepEqual(errors,[]);assert.ok(questions.some(value=>value.includes("Unsent changes")));assert.ok(questions.some(value=>value.includes("Modifications non envoyées")));
 console.log(JSON.stringify({scope:"actual_React_StrictMode_patient_portal_memory_draft_guards",assertions,syntheticPOSTs:commands().length,livePatientIntegration:false}));
}finally{await fixture?.close();}
