// The kind of a nursing task is offered in words, never as the code of its rule, wherever a task is given.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stateLabel} from "../apps/web/lib/clinical/server-message.ts";
const read=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8");

test("the kinds of task have words in English and French",()=>{
 assert.equal(stateLabel("HYGIENE_AND_COMFORT","en"),"Hygiene and comfort");
 assert.equal(stateLabel("HYGIENE_AND_COMFORT","fr"),"Hygiène et confort");
 assert.equal(stateLabel("WOUND_CARE","fr"),"Soin de plaie");
});
test("every list of kinds uses them",()=>{
 for(const f of ["dashboards/doctor/drawn/DoctorTasks.tsx","dashboards/doctor/drawn/DoctorInpatients.tsx","nursing/TaskAssignment.tsx","nursing/NursingWorkbench.tsx"]){
  assert.match(read(f),/stateLabel\(p\.categoryCode,lang\)/,f);
  assert.doesNotMatch(read(f),/\{str\(p\.categoryCode\)\}|p\.categoryDisplay\?\?p\.categoryCode/,f);
 }
});
