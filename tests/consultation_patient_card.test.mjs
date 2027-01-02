/**
 * The patient card of the consultation: QR code and number carry only the patient reference, the phone number is partly hidden, and the
 * blood group is shown only from verified groupings.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import {rememberPatientNumbers} from "../apps/web/lib/registry/patient-number.mjs";
import assert from "node:assert/strict";
import {patientQrPayload,recordNumber,initials,phoneOf,maskPhone,bloodGroupOf,visitFromQueue} from "../apps/web/lib/consultation/patient-card.mjs";

const P="03bcdac6-1111-4222-8333-444455556666";
const E="9f1e2d3c-1111-4222-8333-444455556666";

test("QR and record number carry only the patient reference, in the wristband format scanners read",()=>{
 assert.equal(patientQrPayload(P.toUpperCase()),"MEDICURIA:PATIENT:"+P);
 assert.equal(patientQrPayload("Hervé Fotsing"),null);
 assert.equal(recordNumber(P),null,"never a piece of the reference");
 globalThis.window??={};rememberPatientNumbers({patientId:P,patientNumber:"SPH-0000123"});delete globalThis.window;
 assert.equal(recordNumber(P),"SPH-0000123");
 assert.equal(recordNumber(""),null);
});

test("initials come from the first and last names; no name is a question mark",()=>{
 assert.equal(initials("Hervé Fotsing"),"HF");
 assert.equal(initials("  élodie  "),"É");
 assert.equal(initials("Jean Paul Mbarga Etoa"),"JE");
 assert.equal(initials(null),"?");
});

test("the Health ID comes from the OHN link only, never from an identifier typed at the hospital",()=>{
 const card=readFileSync(new URL("../apps/web/components/consultation/PatientSummaryCard.tsx",import.meta.url),"utf8");
 assert.match(card,/identity\/health-id-links\?patientRef=/);
 assert.match(card,/:link\.phase==="ready"\?t\.notLinked:pending\(link\);/);
 assert.doesNotMatch(card,/healthIdOf/);
});

test("the patient's own phone is shown, an emergency contact or next of kin is not",()=>{
 const contacts=[{use:"EMERGENCY_PHONE",labelEn:"Emergency contact phone",labelFr:null,value:"+237 699 000 111"},{use:"MOBILE",labelEn:"Mobile phone",labelFr:"Téléphone mobile",value:"+237 677 123 412"}];
 assert.equal(phoneOf(contacts),"+237 677 123 412");
 assert.equal(phoneOf([contacts[0]]),null);
 assert.equal(phoneOf(undefined),null);
});

test("a phone number keeps its country code and last three digits; the middle is hidden",()=>{
 assert.equal(maskPhone("+237 677 123 412"),"+237 6•• ••• 412");
 assert.equal(maskPhone("677123412"),"67••••412");
 assert.equal(maskPhone("12345"),"•••••");
 assert.equal(maskPhone(""),null);
});

test("blood group: only verified groupings of this patient count; disagreement is a conflict, nothing verified is not typed",()=>{
 const row=(over)=>({kind:"GROUPING",status:"VERIFIED",patientRef:P,groupCode:"O+",...over});
 assert.deepEqual(bloodGroupOf([row({})],P),{kind:"typed",group:"O+"});
 assert.deepEqual(bloodGroupOf([row({}),row({groupCode:"A+"})],P),{kind:"conflict"});
 assert.deepEqual(bloodGroupOf([row({status:"RECORDED"}),row({patientRef:E}),row({kind:"CROSSMATCH"})],P),{kind:"none"});
 assert.deepEqual(bloodGroupOf({data:[row({groupCode:"AB-"})]},P),{kind:"typed",group:"AB-"});
 assert.equal(bloodGroupOf("nope",P),null);
});

test("the patient card colours a priority by the rule of the doctor's queue: resuscitation and emergent are red, the third level is not",()=>{
 const card=read("components/consultation/PatientSummaryCard.tsx");
 assert.match(card,/data-tone=\{queueAcuity\(\{emergency:v\.emergency,priorityCode:v\.priorityCode/);
 const v=visitFromQueue({entries:[{patientId:P,encounterId:E,priorityCode:"P1",priorityLabelEn:"Resuscitation"}]},{patientId:P,encounterId:E});
 assert.equal(v?.priorityCode,"P1");
});

test("visit facts come from the patient's own queue entry and never from another patient's",()=>{
 const body={entries:[
  {entryId:"a",patientId:E,encounterId:E,pointNameEn:"Room 2"},
  {entryId:"b",patientId:P,encounterId:E,pointNameEn:"General consultation room 1",pointNameFr:"Salle de consultation 1",queuedAt:"2026-12-12T06:50:00Z",
   priorityLabelEn:"Urgent",priorityLabelFr:"Urgent",emergency:false,startedBy:"staff-7"}]};
 const v=visitFromQueue(body,{patientId:P,encounterId:E});
 assert.equal(v?.pointEn,"General consultation room 1");
 assert.equal(v?.startedBy,"staff-7");
 assert.equal(visitFromQueue(body,{entryId:"a",patientId:P}),null);
 assert.equal(visitFromQueue({},{patientId:P}),null);
 assert.equal(visitFromQueue(body,{patientId:"someone"}),null);
});

import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");

test("the clinical workspace is the owner's patient page: summary card, one action row, eight tabs opening on Overview",()=>{
 const chart=read("components/consultation/ConsultationOverview.tsx");
 assert.match(chart,/<PatientSummaryCard patientId=\{patientId\} encounterId=\{encounterId\}/);
 assert.match(chart,/useState<TabKey>\("overview"\)/,"opens on Overview");
 const keys=[...chart.matchAll(/\{key:"(\w+)",label:t\.tab_\1/g)].map(m=>m[1]);
 assert.deepEqual(keys,["overview","vitals","notes","meds","diagnostics","history","visits","followup"]);
 for(const k of keys)assert.equal(chart.split("tab_"+k+":").length-1,2,"EN and FR label for "+k);
 assert.ok(!chart.includes('<aside className="cvw-side"'),"no side column repeating allergies, vitals and medicines");
 assert.match(chart,/data-admit="" onClick=\{\(\)=>setAdmitting\(true\)\}>[^]*?t\.a_admit/,"Admit opens the admission form over the patient");assert.match(readFileSync(new URL("../apps/web/components/encounters/AdmitDrawer.tsx",import.meta.url),"utf8"),/screen="M04-S03"/,"the full admission page stays one press away");
 assert.match(chart,/tabKey="history"[^]*?<PatientDemographicsCard/,"registered details live under Allergies and history");
 assert.match(chart,/\["note","M05-S02",FilePlus2,"a_note"\],\r?\n \["vitals"/,"Write note comes first");
});

test("the summary card reads each fact from its own service and never shows a failed read as none",()=>{
 const card=read("components/consultation/PatientSummaryCard.tsx");
 for(const src of ["summaryUrl(","\"coverages\"","QUEUE_API"])assert.ok(card.includes(src),src);
 assert.ok(card.includes("useBloodGroup(patientId)"),"the blood group is the shared read");
 assert.match(read("lib/blood-bank/use-blood-group.ts"),/api<unknown>\("GET","lab-results",\{query:\{limit:LAB_ROWS,\.\.\.\(patientRef\?\{patientRef\}:\{\}\)\}\}\)/);
 assert.ok(card.includes('notRead:"Not read"')&&card.includes('notRead:"Non lu"'));
 assert.ok(!/NEWS2/.test(card),"no score the services do not send");
 assert.match(card,/alt=\{t\.qrAlt\}/);
 const css=read("components/consultation/patient-summary-card.module.css");
 assert.ok(!/box-shadow|#[0-9a-f]{3,6}\b/i.test(css),"flat, tokens only");
});

test("arrival time reads as how long ago, in both languages, and never for a future or missing time",async()=>{
 const {sinceText}=await import("../apps/web/lib/consultation/patient-card.mjs");
 const now=Date.parse("2026-12-12T09:10:00Z");
 assert.equal(sinceText("2026-12-12T09:10:00Z",now,"en"),"just now");
 assert.equal(sinceText("2026-12-12T08:58:00Z",now,"en"),"12 min ago");
 assert.equal(sinceText("2026-12-12T07:50:00Z",now,"en"),"1 h 20 min ago");
 assert.equal(sinceText("2026-12-12T07:10:00Z",now,"fr"),"il y a 2 h");
 assert.equal(sinceText("2026-12-10T09:10:00Z",now,"fr"),"il y a 2 j");
 assert.equal(sinceText("2026-12-12T10:10:00Z",now,"en"),null);
 assert.equal(sinceText(null,now,"en"),null);
});
