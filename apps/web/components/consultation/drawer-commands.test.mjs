// Audit SY-01: a consultation drawer shows "saved" only for a real success, uses the service's ids, and keeps one key per intent.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fromResult,idFrom,noteRevision,noteSteps,notSavedMessage,outcome} from "./drawer-commands.ts";

const ID="4d1c2b3a-1111-4222-8333-444455556666";

test("only a 2xx with the expected body is saved",()=>{
 assert.deepEqual(outcome(201,{diagnosisId:ID},idFrom("diagnosisId")),{kind:"saved",value:ID});
 for(const status of [400,401,403,404,409,415,422])assert.equal(outcome(status,{error:"x"},idFrom("diagnosisId")).kind,"refused",String(status));
 for(const status of [0,500,502,503])assert.equal(outcome(status,null,idFrom("diagnosisId")).kind,"unknown",String(status));
 assert.equal(outcome(200,{},idFrom("diagnosisId")).kind,"unknown","2xx without the id is not saved");
 assert.equal(outcome(201,{diagnosisId:"local-1"},idFrom("diagnosisId")).kind,"unknown","a malformed id is not accepted");
});
test("client results: refusals and outages are not saved; a disabled module is a refusal",()=>{
 assert.equal(fromResult({ok:false,error:"state_conflict",status:409},idFrom("id")).kind,"refused");
 assert.equal(fromResult({ok:false,error:"lab_unavailable",status:0},idFrom("id")).kind,"unknown");
 assert.equal(fromResult({ok:false,error:"module_not_authorized",status:503},idFrom("id")).kind,"refused");
 assert.deepEqual(fromResult({ok:true,data:{id:ID,replay:false},status:201},idFrom("id")),{kind:"saved",value:ID});
});
test("a note step counts only when the revision moved by one (or is the replay of that step)",()=>{
 assert.equal(noteRevision(4)({revision:5,replay:false}),5);
 assert.equal(noteRevision(4)({revision:5,replay:true}),5);
 assert.equal(noteRevision(4)({revision:4,replay:false}),null);
 assert.equal(noteRevision(4)({}),null);
});
test("note steps: create once, then title, the filled sections and confidentiality",()=>{
 const steps=noteSteps(ID,false,"Visit",{subjective:"cough",objective:"",assessment:" ",plan:"rest"},true);
 assert.deepEqual(steps.map(s=>s.operation+(s.inputs.section?":"+s.inputs.section:"")),["note.create_draft","note.title_draft","note.set_section:history","note.set_section:plan","note.mark_confidential"]);
 assert.ok(steps.every(s=>s.inputs.noteId===ID));
 assert.equal(noteSteps(ID,true,"",{},false).length,0);
});
test("refusal words exist in English and French and never show raw codes",()=>{
 for(const locale of ["en","fr"])for(const o of [{kind:"refused",status:403,code:"x"},{kind:"refused",status:409,code:"state_conflict"},{kind:"refused",status:422,code:"screening_incomplete"},{kind:"unknown",status:0}]){
  const m=notSavedMessage(o,locale);assert.ok(m.length>20,locale+" "+JSON.stringify(o));assert.doesNotMatch(m,/state_conflict|screening_incomplete|_/);}
});
test("the drawer has no 'saved below 500' rule, no invented ids, no fixed UUIDs",()=>{
 const src=readFileSync(new URL("./ConsultationDrawers.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(src,/status\s*<\s*500/);
 assert.doesNotMatch(src,/randomUUID\(\)\s*:\s*"/);
 assert.doesNotMatch(src,/\?\?\s*(commandId|idemKey)\b/,"no command key used as a record id");
 assert.doesNotMatch(src,/IMG-\$\{/,"no invented accession number");
 assert.doesNotMatch(src,/useState\(true\)/,"no safety answer starts as true");
});
