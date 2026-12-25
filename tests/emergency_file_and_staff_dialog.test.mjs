// Emergency patient file, visit list and "Add staff member": what the page says must match what is known (audit of 22 December 2026).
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
 assert.match(s,/NOT_ASSESSED"\)return fr\?"[^"]*interroger le patient":"No allergy information recorded: ask the patient"/);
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
 assert.match(s,/label=\{tr\("Link to existing record"[^>]*href=\{screenRoute\("M01-S05"\)\}/);
 assert.match(s,/<StoredDocuments owner="ed-case"/,"files are attached in the card itself");
});
