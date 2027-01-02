/**
 * Priorities before the hospital has confirmed a list: the published five levels reach the doctor's queue, every screen that gives or shows one says
 * that they are standard values, and the colours of the queue fit the names of those levels. Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {queueAcuity} from "../apps/web/lib/dashboards/doctor.mjs";
import {emergencyCodes,routineCodes} from "../apps/web/lib/triage/next-patient.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const scale=[...read("services/clinical-core/src/main/java/org/medicuria/triage/StandardAcuity.java").matchAll(/Label\("(P\d)",(\d),"([^"]+)","([^"]+)"/g)]
 .map(m=>({code:m[1],rank:Number(m[2]),labelEn:m[3],labelFr:m[4]}));

test("the two highest levels are urgent on the queue, and a level called less urgent or non-urgent never is",()=>{
 const shade=l=>queueAcuity({priorityCode:l.code,priorityLabelEn:l.labelEn});
 assert.deepEqual(scale.map(shade),["urgent","urgent","routine","routine","routine"]);
 // The hospital's own codes say nothing by themselves: the name decides.
 assert.equal(queueAcuity({priorityCode:"GREEN",priorityLabelEn:"Less urgent"}),"routine");
 assert.equal(queueAcuity({priorityCode:"BLUE",priorityLabelEn:"Non-urgent"}),"routine");
 assert.equal(queueAcuity({priorityCode:"A",priorityLabelEn:"Very urgent"}),"urgent");
 assert.equal(queueAcuity({priorityCode:"P5",priorityLabelEn:"Non-urgent",emergency:true}),"urgent");
 assert.equal(queueAcuity({}),"unset");
});
test("triage reads the standard levels as it reads a hospital's own",()=>{
 assert.deepEqual(emergencyCodes(scale),["P1","P2"]);assert.deepEqual(routineCodes(scale),["P5"]);
});
test("every screen that gives or shows a priority says when the values are not confirmed, in both languages",()=>{
 const note=read("apps/web/components/triage/StandardValuesNote.tsx");
 assert.match(note,/en:"[^"]*standard values, to be confirmed by the medical director/);assert.match(note,/fr:"[^"]*valeurs standard, à confirmer par le directeur médical/);
 for(const f of ["triage/ConsultationQueue","triage/TriagePriorityPanel","triage/TriageCommandPanel","triage/AcuityPolicyGovernance","nursing/NurseTriage","dashboards/triage/TriageDashboard","dashboards/doctor/drawn/DoctorTriageForms"])
  assert.match(read("apps/web/components/"+f+".tsx"),/<StandardValuesNote show=/,f);
 assert.match(read("apps/web/lib/triage-connected.mjs"),/a\.standard===true\?\{standard:true\}/,"the web server passes the mark on");
});
