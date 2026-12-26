/** Words of the links between services: two links of the same record are told apart, and nothing is shown as a code. */
import test from "node:test";
import assert from "node:assert/strict";
import {linkName,timerName} from "./service-links.mjs";
test("a link is named by its event first, then by its record",()=>{
 assert.match(linkName(["patient.merged","patient"],"en"),/^Merged patient files/);
 assert.match(linkName(["patient","patient_death"],"en"),/^Patient identity/);
 assert.match(linkName(["lab_result"],"fr"),/programmes de santé/);
});
test("every link and timer the service can name has words in both languages",()=>{
 for(const lang of ["en","fr"]){
  for(const a of ["bed","consultation_call","consultation_intent","consultation_takeover","emergency_consent","imaging_critical","lab_critical","lab_result","maternity_caesarean","medication_question","nurse_doctor_report",
   "nursing_incident","nursing_task","observation_alert","observation_policy","patient","theatre_change","triage_escalation"])assert.doesNotMatch(linkName([a],lang),/_|:/,a);
  for(const k of ["LAB_CRITICAL","IMAGING_CRITICAL","NURSING_TASKS","THEATRE_CHANGES"])assert.doesNotMatch(timerName(k,lang),/_/);
 }
 assert.doesNotMatch(linkName(["patient_death"],"en"),/patient_death/);
});
