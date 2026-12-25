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
