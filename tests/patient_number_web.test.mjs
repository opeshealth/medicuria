// Owner decision, 23 December 2026: every patient has a hospital patient number, SPH-0000123. The pages show the number the registry gave and never
// the first characters of the internal reference; a patient is found by the number however it is typed or scanned. Made-up references only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
globalThis.window??={};
const n=await import("../apps/web/lib/registry/patient-number.mjs");
const {recordNumber,classifyQuery}=await import("../apps/web/lib/registry/patient-search.ts");
const {searchBody}=await import("../apps/web/lib/registry/find-patients.ts");
const {patientSearchBody}=await import("../apps/web/lib/billing-and-cashier/patient-find.ts");
const {readWristband}=await import("../apps/web/lib/blood-bank/bedside.ts");
const A="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",B="1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",C="2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const web=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");

test("a number is shown only when the registry gave it, never a piece of the reference",()=>{
 n.forgetPatientNumbers();
 assert.equal(n.patientNumber(A),"");assert.equal(recordNumber(A),"—");
 n.rememberPatientNumbers({items:[{patientId:A,patientNumber:"SPH-0000123"},{patientId:B,recordNumber:null}],pair:{motherPatientId:C.toUpperCase(),motherPatientNumber:"PPH-0000124"}});
 assert.equal(recordNumber(A.toUpperCase()),"SPH-0000123");assert.equal(recordNumber(C),"PPH-0000124");assert.equal(recordNumber(B),"—");
 n.rememberPatientNumbers({patientId:B,patientNumber:"1A1B2C3D"});assert.equal(n.patientNumber(B),"","not a patient number");
 n.forgetPatientNumbers();assert.equal(n.patientNumber(A),"","the next person starts with none");
});
test("the number is recognised without zeros, dash or capitals, and a name, a telephone, a birth date and an old paper code stay what they are",()=>{
 for(const typed of ["SPH-0000123","sph-123","sph123","SPH 0000123","sph – 123","123","0000123","H1-0000123"]){
  assert.deepEqual(searchBody(typed),{patientNumber:typed},typed);assert.deepEqual(patientSearchBody(typed),{patientNumber:typed},typed);assert.equal(classifyQuery(typed).kind,"number",typed);
 }
 assert.deepEqual(searchBody("677123456"),{phone:"677123456"});assert.equal(classifyQuery("+237 677 12 34 56").kind,"phone");assert.equal(classifyQuery("00237677123456").kind,"phone");
 assert.deepEqual(searchBody("01/02/1990"),{dateOfBirth:"1990-02-01"});assert.deepEqual(searchBody("Marie Ngono"),{legalName:"Marie Ngono"});
 assert.deepEqual(searchBody("0a1b2c3d"),{recordPrefix:"0a1b2c3d"});assert.equal(n.patientNumberSearch("0"),null);assert.equal(n.patientNumberSearch("1234/19"),null);
});
test("a scanned wristband number names only a patient this page has read",()=>{
 n.forgetPatientNumbers();
 assert.deepEqual(readWristband("SPH-0000123"),{kind:"recordNumberOnly"});
 n.rememberPatientNumbers({patientId:A,patientNumber:"SPH-0000123"});
 assert.deepEqual(readWristband("sph-0000123"),{kind:"patient",patientId:A});
 assert.deepEqual(readWristband("SPH-0000124"),{kind:"recordNumberOnly"});assert.deepEqual(readWristband("0000123"),{kind:"unreadable"});
 assert.deepEqual(readWristband("MEDICURIA:PATIENT:"+B),{kind:"patient",patientId:B});
});
test("nothing cuts a patient reference to make a number, and things that are not patients keep their short code",()=>{
 for(const f of ["lib/registry/patient-search.ts","lib/consultation/patient-card.mjs","lib/dashboards/nurse.mjs","lib/blood-bank/bedside.ts","lib/app-shell/patient-names.ts","lib/pharmacy/patient-name.mjs","components/shared-pickers/pickers.tsx",
  "components/blood-bank/BloodBankWorkbenchPrint.tsx","components/billing-and-cashier/cx/Books.tsx","components/pharmacy/PharmacyDetailPages.tsx"])
  assert.doesNotMatch(web(f),/patient(?:Id|Ref|_ref)?\)?\.slice\(0, ?8\)/,f);
 assert.equal(n.shortCode(A),"0A1B2C3D");assert.match(web("components/surgery-and-theatre/M14Workbench.tsx"),/shortCode\(caseRef\)/);
});

test("the patient list of a form reads all its names together, not one by one",()=>{
 const picker=readFileSync(new URL("../apps/web/components/shared-pickers/pickers.tsx",import.meta.url),"utf8");
 assert.match(picker,/const names=usePatientIdentities\(options\.map\(r=>r\.patientId\)\);/);
 assert.doesNotMatch(picker,/for\(const r of options\)/);
});
test("the patient list shows the date of birth day first",()=>{
 const src=readFileSync(new URL("../apps/web/components/shared-pickers/pickers.tsx",import.meta.url),"utf8");
 assert.equal(src.match(/dayFirst\((d\?\.dob|detail\.data\.dateOfBirth)\)/g)?.length,3);
});
