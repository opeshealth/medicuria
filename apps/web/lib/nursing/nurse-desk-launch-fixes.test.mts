/**
 * The nurse's desk, launch test of 28 December 2026 (NW4, NW6, NW7, NW8, NW9). Reads the sources and runs the receiver rule.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as receivers from "./handover-receivers.ts";

const src=(path:string)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const person=(n:number,role:string,department="Medicine")=>({userRef:"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),displayName:"Person "+n,role,department});

// NW4
test("Hand over to offers nursing jobs only, in the same groups", () => {
 const me=person(1,"Nurse"),list=[me,person(2,"Infirmière","Medicine"),person(3,"Midwife","Maternity"),person(4,"Doctor"),person(5,"Cashier","Finance"),person(6,"Security guard","Security"),
  person(7,"Assistant nurse","Surgery"),person(8,"Aide-soignante","Surgery"),person(9,"Ward manager","Medicine"),person(10,"Pharmacy assistant","Pharmacy"),person(11,"Medical assistant","Outpatients")];
 const g=receivers.handoverReceivers(list,me.userRef);
 assert.deepEqual(g.ward.map(e=>e.displayName),["Person 2","Person 9"]);
 assert.deepEqual(g.nurses.map(e=>e.displayName),["Person 3","Person 7","Person 8"]);
 assert.deepEqual(g.others,[]);
});
test("a directory whose job titles name no nursing job at all still offers its people, so a handover stays possible", () => {
 const g=receivers.handoverReceivers([person(1,"Staff"),person(2,"Staff"),person(3,"")],person(1,"Staff").userRef);
 assert.equal(g.others.length,2);
});
test("the task forms offer nursing staff only", () => {
 const list=[person(1,"Nurse"),person(2,"Doctor"),person(3,"Auxiliary nurse"),person(4,"Cashier")];
 assert.deepEqual((receivers as any).nursingStaff(list).map((e:{displayName:string})=>e.displayName),["Person 1","Person 3"]);
 assert.equal((receivers as any).nursingStaff([person(1,"Staff"),person(2,"")]).length,2);
 assert.match(src("components/nursing/TaskAssignment.tsx"),/nursingStaff\(staff\.entries\)/);
 assert.match(src("components/nursing/NurseNewTask.tsx"),/nursingStaff\(staff\.entries\)/);
 assert.match(src("components/nursing/NursingWorkbench.tsx"),/nursingStaff\(staff\.entries\)/);
});

// NW6
test("the ward worklist prints the release-gate sentence only when the service refused the module", () => {
 const s=src("components/nursing/NursingWorkbench.tsx");
 assert.doesNotMatch(s,/\{!drawnOnly&&<p className=\{styles\.warning\} role="note">\{t\.gated\}<\/p>\}/);
 assert.match(s,/\{state==="gated"&&!drawnOnly&&<p className=\{styles\.warning\} role="note">\{t\.gated\}<\/p>\}/);
 // The gate itself stays: a refused module still locks the page.
 assert.match(s,/r\.error==="module_not_authorized"\)\{setState\("gated"\)/);
 assert.match(s,/const locked=state==="gated"\|\|/);
});
test("the ward worklist shows no figure tile without a data source", () => {
 const s=src("components/nursing/NursingWorkbench.tsx");
 assert.doesNotMatch(s,/\[t\.kDone,null,/);
 assert.doesNotMatch(s,/DRAWN_TEXT\[lang\]\.notYet/);
});

// NW7
test("the ward worklist has one New task button, and it opens the task form", () => {
 const s=src("components/nursing/NursingWorkbench.tsx"),a=src("components/nursing/TaskAssignment.tsx");
 assert.match(s,/<TaskAssignment initialWard=\{f\.ward\} openRequest=\{assignRound\} ownOpenButton=\{false\}\/>/);
 assert.match(s,/data-open-task-form=""[^>]*onClick=\{\(\)=>setAssignRound\(n=>n\+1\)\}/);
 assert.match(a,/\{ownOpenButton&&<button type="button"[^>]*onClick=\{start\}>/);
 assert.match(a,/if\(openRequest>0\)start\(\);/);
});

// NW8
test("the tile Vital signs due opens the Vital signs list", () => {
 const s=src("components/dashboards/nurse/NurseDashboard.tsx");
 assert.match(s,/\{key:"vitals",label:h\.vitalsDue,[^\n]*href:"\/workforce\/nurse\?view=vitals"/);
 assert.doesNotMatch(s,/\{key:"vitals",label:h\.vitalsDue,[^\n]*href:screenRoute\(SCREENS\.capture\)/);
});

// NW9
test("Doctor's orders leaves out a medicine whose stay has ended, and names the prescriber from every staff source", () => {
 const s=src("components/nursing/NurseDoctorOrders.tsx");
 assert.match(s,/str\(x\.status\)==="AUTHORIZED"&&x\.stayEnded!==true/);
 assert.match(s,/useWardStaff\(\)/);
 assert.match(s,/staff\.find\(str\(ref\)\)\?\.displayName\?\?colleague\(known,str\(ref\)\)\?\.displayName/);
});
