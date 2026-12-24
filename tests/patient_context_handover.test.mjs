/**
 * The patient passed from screen to screen: read once, for a short time, never with another patient's visit or triage case.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {handOffActivePatient,takeActivePatient,clearActivePatient,isRecordId} from "../apps/web/lib/patient-context/active-patient.ts";
import {takeObservationCaptureHandoff} from "../apps/web/lib/clinical-notes-and-diagnoses/observation-handoff.ts";

const patient="11111111-1111-4111-8111-111111111111",encounter="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333",kase="44444444-4444-4444-8444-444444444444";

test("a handed patient and visit are read once, in lower case",()=>{
 assert.equal(handOffActivePatient({patient:patient.toUpperCase(),encounter},1000),true);
 assert.deepEqual(takeActivePatient(null,1001),{patient,encounter,handed:true});
 assert.equal(takeActivePatient(null,1002),null,"one use");
});

test("a patient without a visit is handed alone; the visit is never invented",()=>{
 handOffActivePatient({patient},1000);
 assert.deepEqual(takeActivePatient(null,1001),{patient,encounter:"",handed:true});
});

test("malformed identifiers hand nothing and clear an older hand-over",()=>{
 handOffActivePatient({patient,encounter},1000);
 assert.equal(handOffActivePatient({patient:"not-a-uuid",encounter},1001),false);
 assert.equal(takeActivePatient(null,1002),null);
 handOffActivePatient({patient,encounter:"bad"},1000);
 assert.deepEqual(takeActivePatient(null,1001),{patient,encounter:"",handed:true},"a malformed visit is dropped, the patient kept");
});

test("an expired hand-over is not restored",()=>{
 handOffActivePatient({patient,encounter},1000);
 assert.equal(takeActivePatient(null,1000+121000),null);
});

test("the screen's own seed wins and consumes the generic hand-over",()=>{
 handOffActivePatient({patient:other,encounter},1000);
 assert.deepEqual(takeActivePatient({patient,encounter:kase},1001),{patient,encounter:kase,handed:true});
 assert.equal(takeActivePatient(null,1002),null,"the generic hand-over was consumed too");
});

test("a seed patient without a visit never borrows another patient's visit",()=>{
 handOffActivePatient({patient:other,encounter},1000);
 assert.deepEqual(takeActivePatient({patient},1001),{patient,encounter:"",handed:true});
});

test("a seed patient keeps the visit handed over with that same patient",()=>{
 handOffActivePatient({patient,encounter},1000);
 assert.deepEqual(takeActivePatient({patient},1001),{patient,encounter,handed:true});
});

test("the triage case travels with its own patient only",()=>{
 handOffActivePatient({patient,triageCase:kase},1000);
 assert.deepEqual(takeActivePatient(null,1001),{patient,encounter:"",triageCase:kase,handed:true});
 handOffActivePatient({patient,triageCase:kase},1000);
 assert.deepEqual(takeActivePatient({patient:other},1001),{patient:other,encounter:"",handed:true});
});

test("clearActivePatient drops what was not read",()=>{
 handOffActivePatient({patient,encounter},1000);
 clearActivePatient(1001);
 assert.equal(takeActivePatient(null,1002),null);
});

test("older addresses are honoured once and the identifiers are removed, other keys kept",()=>{
 const replaced=[];
 globalThis.window={location:{search:`?patientId=${patient}&encounterId=${encounter}&tab=rounds`,pathname:"/workforce/x",hash:""},history:{state:null,replaceState:(_s,_t,url)=>replaced.push(url)}};
 try{
  assert.deepEqual(takeActivePatient(null,1000),{patient,encounter,handed:true});
  assert.deepEqual(replaced,["/workforce/x?tab=rounds"]);
 }finally{delete globalThis.window;}
});

test("the vitals screen also receives its own observation hand-over",()=>{
 globalThis.document={cookie:"__Host-synq_ops_csrf=abc"};
 try{
  handOffActivePatient({patient,encounter,target:"M06-S01"},Date.now());
  assert.deepEqual(takeObservationCaptureHandoff(),{patient,encounter});
  clearActivePatient();
 }finally{delete globalThis.document;}
});

test("isRecordId accepts only well-formed UUIDs",()=>{
 assert.equal(isRecordId(patient),true);
 for(const bad of ["",null,undefined,7,"11111111-1111-1111-1111-111111111111x"])assert.equal(isRecordId(bad),false);
});

test("PatientTaskLink builds addresses without identifiers",()=>{
 const src=readFileSync(new URL("../apps/web/components/encounters/PatientTaskLink.tsx",import.meta.url),"utf8");
 assert.match(src,/IDENTIFYING=\/\^\(patient\|patientid\|encounter\|encounterid\|note\|noteid\|order\|orderid\|case/);
 assert.match(src,/workspaceNavigationIntent\(event,href\);\s*(?:if\(result\)\{handOffResult\(result\);return;\}\s*)?const visit/,"the shell intent runs before the hand-over is written");
 assert.doesNotMatch(src,/sessionStorage|localStorage/);
});

test("PatientContextBar offers the agreed props and reads the shared hand-over",()=>{
 const src=readFileSync(new URL("../apps/web/components/encounters/PatientContext.tsx",import.meta.url),"utf8");
 assert.match(src,/details\?:string/);
 assert.match(src,/lockVisit\?:boolean/);
 assert.match(src,/takeActivePatient\(\)/);
});
