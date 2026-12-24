/** REG-01, REC-14, REG-03: a chart shows what was recorded on a record merged into it, new work stays on the record in use, and emergencies are on the timeline. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inChart} from "../apps/web/lib/patients/chart-of.mjs";
import {visitsToRead,labOrders} from "../apps/web/lib/clinical-documents/clinical-documents.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const J="services/clinical-core/src/main/java/org/medicuria/",W="apps/web/components/";
const P="11111111-1111-4111-8111-111111111111",OLD="22222222-2222-4222-8222-222222222222",X="33333333-3333-4333-8333-333333333333",E="44444444-4444-4444-8444-444444444444";

test("a row belongs to the chart when it was filed there or the service says so, and never otherwise",()=>{
 assert.ok(inChart({patientId:P},P));assert.ok(inChart({patientId:OLD,chartPatientId:P.toUpperCase()},P));
 for(const [row,p] of [[{patientId:OLD},P],[{patientId:OLD,chartPatientId:X},P],[{},P],[null,P],[{patientId:""},""]])assert.equal(inChart(row,p),false);
 assert.equal(visitsToRead([{patientId:OLD,chartPatientId:P,encounterId:E}],P).length,1);assert.equal(visitsToRead([{patientId:OLD,encounterId:E}],P).length,0);
 assert.equal(labOrders({orders:[{patientId:OLD,chartPatientId:P,orderId:E}]},P).length,1);
});
test("laboratory, imaging, visits and emergencies use the one rule for merged records, and say whose row it is",()=>{
 for(const f of ["laboratory/LabOrderService","imaging/ImagingJdbc"])assert.match(read(J+f+".java"),/ChartRecords\.belongs\(/,f);
 for(const f of ["laboratory/LabOrderService","imaging/ImagingJdbc","longitudinal/EncounterWorklistHttpHandler"])assert.match(read(J+f+".java"),/\\?"chartPatientId\\?"/,f);
 assert.match(read(J+"triage/EmergencyCaseEvents.java"),/ChartRecords\./);
});
test("the screens read the whole chart, and the pickers that write keep to the record in use",()=>{
 for(const f of ["encounters/PatientRecord","clinical-documents/ClinicalDocuments","care-chart/PatientCareChart"])assert.match(read(W+f+".tsx"),/encounter-worklist-chart\//,f);
 assert.match(read(W+"shared-pickers/pickers.tsx"),/encounter-worklist-patient\//);assert.doesNotMatch(read(W+"shared-pickers/pickers.tsx"),/encounter-worklist-chart/);
 const record=read(W+"encounters/PatientRecord.tsx");
 assert.match(record,/longitudinal\/\$\{owner\}\/\$\{e\}/);assert.match(record,/patient:patientId,encounter:workVisit/);
 const policy=read("apps/web/lib/beds/proxy-policy.ts");assert.match(policy,/GET_WORKLIST_CHART\.test\(route\)\)return base\+[^\n]*&chart=true/);
});
test("the timeline shows the emergencies of the patient and no longer says they are missing",()=>{
 const t=read(W+"encounters/RecordTimeline.tsx");
 assert.match(t,/triage\/emergency\/patients\//);assert.match(t,/emergencyEntries\(bodies/);
 assert.doesNotMatch(t,/emergency events are not in this list|événements des urgences ne sont pas/);
 assert.match(read("contracts/openapi/medicuria-m03-emergency-case-events-v1.yaml"),/\/triage\/emergency\/patients\/\{patientId\}\/events:/);
});
test("a refused correction of the patient's details says what to do next, in both languages",()=>{
 const t=read(W+"dashboards/office/ReceptionWorkflows.tsx");
 assert.match(t,/r\.status===403\?\(body\.correction\?t\.askCorrection:t\.forbidden\)/);assert.equal(t.split("askCorrection:\"").length,3);
});
