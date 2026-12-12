// Source-level guard: a signed triage case must stay reachable for both priority and consultation-point assignment. Not a browser or database test.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const priority=read("apps/web/components/triage/TriagePriorityPanel.tsx");
const assign=read("apps/web/components/triage/ConsultationAssignStep.tsx");
// The signed assessments of the move form and of the triage queue come from one reader.
const signedCases=read("apps/web/components/triage/signed-cases.ts");
const queue=read("apps/web/components/triage/ConsultationQueue.tsx");
const workspace=read("apps/web/components/triage/TriageAssessmentWorkspace.tsx");
const bff=read("apps/web/lib/clinical-cell.mjs");
const handler=read("services/clinical-core/src/main/java/org/medicuria/triage/TriageFacilityQueueHttpHandler.java");

test("signed cases are listed from views without a time window, and both steps are mounted",()=>{
 assert.match(priority,/view=AWAITING_PRIORITY/);
 assert.doesNotMatch(priority,/ARRIVALS_SINCE&after/);
 assert.match(signedCases,/view=AWAITING_ASSIGNMENT/);
 assert.match(signedCases,/view=AWAITING_PRIORITY/);
 assert.match(assign,/loadSignedCases\(\)/);
 assert.match(workspace,/<SecondClinicianStep /);
 assert.match(workspace,/<ConsultationAssignStep /);
});

test("the BFF and the service both accept the two views",()=>{
 for(const view of ["AWAITING_PRIORITY","AWAITING_ASSIGNMENT"]){
  assert.ok(bff.includes(`"${view}"`),"BFF allowlist misses "+view);
  assert.ok(handler.includes(`"${view}"`),"service misses "+view);
 }
});

test("assignment passes on only the recorded priority and is never blocked on it",()=>{
 assert.match(assign,/row\.priorityCode\?\{priorityCode:row\.priorityCode\}/);
 // Nothing is sent without a patient and a point; focus goes to the first one that is missing.
 assert.match(assign,/if\(!row\|\|!point\)\{setMissing\(true\);requestAnimationFrame\(\(\)=>\(!row\?patientRef:pointRef\)\.current\?\.focus\(\)\);return;\}/);
 assert.match(assign,/disabled=\{busy\}/);
});

test("a failed load never reads as an empty queue",()=>{
 for(const source of [assign,queue])assert.match(source,/does not mean nobody is waiting/);
 assert.match(queue,/useAutoRefresh\(load/);
});
