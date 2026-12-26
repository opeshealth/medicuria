// The sender of a handover can take it back on the Handover page, and a refused dose says who can lift the stop.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
test("a handover waiting to be accepted is listed for its sender, with Withdraw and a reason",()=>{
 const s=read("components/nursing/NursingWorkbench.tsx");
 assert.match(s,/sentOpen=\(sentByMe\.rows\?\?\[\]\)\.filter\(h=>str\(h\.status\)==="SUBMITTED"\)/);
 assert.match(s,/data-handover-sent-open=""/);
 assert.match(s,/sendBack\.withdraw\?"\/withdraw":"\/reject"/);
 assert.equal((s.match(/withdrawTitle:"/g)??[]).length,2);
});
test("no registration to give medicines: the message names who can record it, in English and French",()=>{
 const s=read("components/nursing/nurse-medication-round-i18n.ts");
 assert.match(s,/x_no_active_privilege:"[^"]*Human Resources/);
 assert.match(s,/x_no_active_privilege:"[^"]*ressources humaines/);
});
test("the round note names each medicine once, with a plain unit, and still counts what it does not show",()=>{
 const s=read("components/nursing/WardRoundNote.tsx");
 assert.match(s,/eachMedicine\.slice\(0,SHOWN\)/);
 assert.match(s,/unitOf\(d\.unit\)/);
 assert.match(s,/eachMedicine\.length-SHOWN/);
});
test("ward pages name the nurse who wrote a reading, not a reference",()=>{
 for(const f of ["WardRound","NursePatientRecord","NursePatientPrints"])assert.match(read("components/nursing/"+f+".tsx"),/useWardStaff\(/);
});
test("a colleague replaces a handover nobody accepted: found, confirmed with both names, withdrawn with a reason, then sent",async()=>{
 const {openHandover}=await import("../apps/web/components/nursing/handover-records.mjs");
 assert.equal(openHandover([{handoverId:"a",status:"ACKNOWLEDGED"},{handoverId:"b",status:"SUBMITTED"}]).handoverId,"b");
 assert.equal(openHandover([{handoverId:"a",status:"WITHDRAWN"}]),null);assert.equal(openHandover(undefined),null);
 const s=read("components/nursing/NurseWriteHandover.tsx");
 assert.match(s,/r\.error==="handover_open_exists"\)\{const why=await replaceOpen\(n\);/);
 assert.ok(s.indexOf("confirmAccessible(t.replace")<s.indexOf('"/withdraw"'),"nothing is withdrawn before the nurse confirms");
 assert.equal((s.match(/replaceTitle:"/g)??[]).length,2);
});
test("who may withdraw is a hospital rule, on by default, kept by the database",()=>{
 const sql=readFileSync(new URL("../services/clinical-core/db/migration/V1500__m10_m09_open_handover_and_dose_batch.sql",import.meta.url),"utf8");
 assert.match(sql,/decided_by = sender_id OR colleague_withdrawal_allowed IS TRUE/);
 const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java",import.meta.url),"utf8");
 assert.match(java,/"nursing\.handover_withdrawn_by_colleague",true/);assert.match(java,/"medication\.dose_batch_and_expiry",true/);
});
test("a nurse who may not record doses reads it at the top, on the list and on the patient, before any form",()=>{
 const s=read("components/nursing/NurseMedicationRound.tsx");
 assert.equal((s.match(/\{mayNotNotice\}/g)??[]).length,2);assert.match(s,/\{!mayNotRecord&&idBlock\}/);
 assert.match(s,/mayRecordDoses===false/);assert.match(s,/batchAndExpiryRequired!==false/);
});
test("bed board: an empty bed that waits for cleaning says so in the table and is marked clean in one press",()=>{
 const s=read("components/beds/BedBoard.tsx");
 assert.match(s,/stateOf\(b\)\+cleaningWords\(b\)/);
 assert.match(s,/bedKind\(b\)==="free"&&metaOf\(b\)\.evs!=="CLEAN"\?<div[^>]*><button[^\n]*setMeta\(b,\{evs:"CLEAN"\}\)/);
});
