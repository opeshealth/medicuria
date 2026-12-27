// Emergency patient file, visit list and "Add staff member": what the page says must match what is known (audit of 22 December 2026).
import {allergyGapWords} from "../apps/web/lib/allergies/allergy-reading.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const ED="apps/web/components/dashboards/triage/emergency/";

test("the header of the emergency file shows the sex and age of the registration, not fixed words",()=>{
 const s=read(ED+"EdCase.tsx"),header=s.slice(s.indexOf('className="who360"')).split("\n")[0];
 assert.match(header,/\{sexWord\} · \{ageWord\}/);assert.doesNotMatch(header,/age unknown/);
});
test("allergies nobody asked about say so and send staff to the patient; never none, never a broken read",()=>{
 const s=read(ED+"ed-file.ts");
 assert.match(s,/NOT_ASSESSED"\)return allergyGapWords\("not-assessed",lang\)/);
 assert.match(allergyGapWords("not-assessed","en"),/ask the patient/);assert.match(allergyGapWords("not-assessed","fr"),/interroger le patient/);
 // The web answers 404 when the job has no right to the read: that is a refusal, not a service that failed.
 assert.match(s,/s===401\|\|s===403\|\|s===404\?"denied"/);
 assert.match(s,/mayRead\("allergies"\)/);
});
test("the triage nurse reads and records allergies, so the answer on the triage card reaches the record (TRI-16); correcting stays with the doctor",()=>{
 const line=read("deploy/synthetic/init/pilot-roles.catalog").split(/\r?\n/).filter(l=>l.startsWith("triagenurse|clinical|")).join(",");
 for(const right of ["read","record","assess"])assert.match(line,new RegExp("allergy:"+right+"\\b"));
 assert.doesNotMatch(line,/allergy:(?:correct|reconcile)/);
});
test("the priority policy panel is left out for a job that may not read it, whichever way the refusal is worded",()=>{
 assert.match(read("apps/web/components/triage/AcuityPolicyGovernance.tsx"),/\[401,403,404\]\.includes\(r\.status\)\)setState\("hidden"\)/);
});
test("a patient without an open visit: the page says who opens it, in both languages",()=>{
 const s=read("apps/web/components/shared-pickers/pickers.tsx");
 assert.doesNotMatch(s,/No encounter is visible/);
 assert.match(s,/encEmpty:"No open visit[^"]*A doctor opens the visit first/);assert.match(s,/encEmpty:"Aucune consultation[^"]*Un médecin ouvre d’abord la consultation/);
});
test("Add staff member closes once everything is saved and the page says it; a part that waits stays on screen",()=>{
 const s=read("apps/web/components/hr/people/DepartmentRole.tsx");
 assert.match(s,/const finish=/);assert.match(s,/if\(!person&&lines\.every\(l=>l\.tone==="ok"\)\)\{say\(/);
 assert.equal(s.match(/setDone\(/g).length,1,"every success goes through finish()");
});
/** 25 December 2026: these three opened a form that nobody could save and that only pointed to another place. */
test("Reassess, Link to existing record and Attach file never open a form that cannot be saved",()=>{
 const s=read(ED+"EdCase.tsx");
 assert.doesNotMatch(s,/(?:doneBtn|f\.open)\("(?:reassess|link|attach)"/);
 assert.equal(s.match(/<OpenLink [^>]*href=\{reassessHref\(row\)\}/g)?.length,2,"the header and the triage tab open the repeat triage in one press");
 assert.match(s,/label=\{tr\("Link to existing record"[^>]*href=\{detailedPath\("M01-S05"\)\}/);
 assert.match(s,/<StoredDocuments owner="ed-case"/,"files are attached in the card itself");
});

test("the emergency file writes readings in words, names the doctor's part truly, and keeps the critical pill the size of a pill",()=>{
 const src=readFileSync(new URL("../apps/web/components/dashboards/triage/emergency/EdCase.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(src,/map\(o=>\[?o\.code/,"no raw reading code on the page");
 assert.doesNotMatch(src,/row\.assigned\?/,"the triage nurse of the case is not the doctor");
 assert.match(src,/state\?\.stage==="OBSERVATION"&&<Btn key="bt"/);
 // The resuscitation tab offers an entry or an end only while one runs, and otherwise the start.
 assert.match(src,/extra=\{clinical&&rec\?\.running\?<Row>/);assert.match(src,/:clinical&&\(resus\.rec===null\|\|rec\)\?<Btn primary icon=\{HeartPulse\}/);
 const css=readFileSync(new URL("../apps/web/components/dashboards/dw/dw.module.css",import.meta.url),"utf8");
 assert.match(css,/\.pill\.crit\)\{display:inline-flex;gap:0;margin-bottom:0;/);
});

test("Start treatment opens the patient's consultation at once, not a list to find the patient in",()=>{
 const src=readFileSync(new URL("../apps/web/components/dashboards/triage/emergency/EdCase.tsx",import.meta.url),"utf8");
 assert.match(src,/handOffActivePatient\(\{patient:row\.patientId,encounter:"",triageCase:null,target:"M05-S01"\}\);router\.push\(patientTaskHref\("M05-S01",CONSULT_PRESS\)/);
});

test("a full emergency department can be handed over: the page, the web tier and the service agree on a hundred patients",async()=>{
 const {parseHandoverCommand}=await import("../apps/web/lib/emergency-handover.mjs");
 const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),pairs=n=>Array.from({length:n},(_,i)=>id(i)+":"+id(i+500)).join(",");
 const write=n=>parseHandoverCommand("write",{commandId:id(1),message:"All stable",patients:pairs(n)});
 for(const n of [0,7,51,100])assert.ok(write(n),n+" patients");
 assert.equal(write(101),null);
 // Somebody not opened from reception yet has no case, and one such name would refuse the whole handover.
 const src=readFileSync(new URL("../apps/web/components/dashboards/triage/emergency/EdScreens.tsx",import.meta.url),"utf8");
 assert.match(src,/HANDOVER_MAX=100/);assert.match(src,/queue\.filter\(r=>!ed\.arrivals\.has\(r\.caseId\)&&!hasLeft/);
 const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/triage/ShiftHandoverHttpHandler.java",import.meta.url),"utf8");
 assert.match(java,/StrictJson\.parse\(raw,16,ShiftHandoverRecord\.TEXT_MAX\)/);assert.match(java,/&&!db\.known\(p\.caseId\(\),p\.patientId\(\)\)/);
});

test("the emergency list never counts patients it has not read yet as nobody",()=>{
 const src=readFileSync(new URL("../apps/web/components/dashboards/triage/emergency/EdScreens.tsx",import.meta.url),"utf8");
 assert.match(src,/q5=\(n:number\)=>partly\?"—":q4\(n\)/);
 for(const id of ["all","doctor","handed"])assert.match(src,new RegExp('\\{id:"'+id+'",label:[^,]+,n:q5\\('),id);
});

test("an admission from the emergency room opens the missing visit, so the bed is asked in the same press",()=>{
 const src=readFileSync(new URL("../apps/web/components/dashboards/triage/emergency/ed-outcome-steps.ts",import.meta.url),"utf8");
 const bed=src.slice(src.indexOf("export async function requestWardBed"),src.indexOf("export async function signDeath"));
 assert.match(bed,/visit\?visit\.encounterId:await startVisit\(patientId\)/);
 assert.match(bed,/visit==="unread"/,"a visit that could not be read never leads to a second one");
 assert.match(bed,/adtCommand\(patientId,encounterId,"encounter\.request_admission"/);
});

test("a bed that was not asked for can still be asked after a reload, and only when that is certain",()=>{
 const read=f=>readFileSync(new URL("../apps/web/components/dashboards/triage/emergency/"+f,import.meta.url),"utf8");
 const steps=read("ed-outcome-steps.ts"),asked=steps.slice(steps.indexOf("export async function bedNotAsked"),steps.indexOf("export async function signDeath"));
 assert.match(asked,/visit==="unread"\)return false/);assert.match(asked,/!!sum\.adt&&!sum\.adt\.admissionRequested/);
 const page=read("EdCase.tsx"),at=page.indexOf("void bedNotAsked(");
 assert.ok(at>0&&at<page.indexOf(" if(!row){"),"a hook never stands behind the early answer of the page");
});
