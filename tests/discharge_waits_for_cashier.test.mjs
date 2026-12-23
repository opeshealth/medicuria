// An unpaid inpatient's discharge waits for the cashier (owner decision, 22 December 2026): one truth for the ward, the doctor, the cashier and management.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {billingStateWords,dischargeStatus,isDischargeWait,stayPaymentWords,withoutPayment} from "../apps/web/lib/beds/discharge-payment.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("the ward reads that it waits for the cashier, and never unpaid when billing is silent",()=>{
 assert.equal(stayPaymentWords({state:"WAITING_FOR_CASHIER",billingState:"PARTIAL"},"en"),"Waiting for the cashier · Partly paid");
 assert.equal(stayPaymentWords({state:"WAITING_FOR_CASHIER",billingState:"UNPAID"},"fr"),"En attente de la caisse · Non payé");
 assert.equal(stayPaymentWords({state:"BILLING_NOT_ANSWERING",billingState:null},"en"),"Billing is not answering");
 for(const state of ["CLEARED","NOT_NEEDED"])assert.equal(stayPaymentWords({state,billingState:null},"en"),null);
 assert.equal(stayPaymentWords(undefined,"en"),null);
 assert.ok(isDischargeWait("waiting_for_cashier")&&isDischargeWait("billing_not_answering")&&!isDischargeWait("permission_denied"));
});
test("the clearance card says what billing says",()=>{
 assert.equal(dischargeStatus({},"en"),null);
 assert.deepEqual(dischargeStatus({dischargeCleared:false,dischargeState:"UNPAID",dischargeSignedAt:"2026-12-22T10:00:00Z"},"en"),{done:false,signed:true,text:"Discharge signed, waiting for the cashier · Not paid"});
 assert.equal(dischargeStatus({dischargeCleared:true,dischargeState:"RELEASED"},"en").text,"Released by management, still owed");
 assert.equal(dischargeStatus({dischargeCleared:true,dischargeState:"UNVERIFIED_ELECTRONIC"},"en").text,"Paid");
 assert.equal(billingStateWords("CHARGES_TO_BE_PRICED","fr"),"Prix manquant");
 assert.equal(billingStateWords("SOMETHING_NEW","en"),"Not settled");
});
test("going on without the cashier needs a reason",()=>{
 assert.equal(withoutPayment("URGENT_TRANSFER"," x "),null);
 assert.deepEqual(withoutPayment("BILLING_SILENT","  billing   is down "),{basis:"BILLING_SILENT",reason:"billing is down"});
});
test("the doctor's discharge succeeds while the bed waits, and both desks read the shared answer",()=>{
 assert.match(read("apps/web/components/dashboards/doctor/drawn/ward-handoffs.ts"),/waiting:[^}]*isDischargeWait\(done\.code\)/);
 for(const f of ["billing-and-cashier/cx/CashierDesk.tsx","dashboards/office/OfficeDashboard.tsx"])assert.match(read("apps/web/components/"+f),/dischargeStatus\(/);
 for(const f of ["dashboards/office/OfficeDashboard.tsx","analytics/director/DirectorWorkspace.tsx"])assert.match(read("apps/web/components/"+f),/<DischargesWaiting /);
 for(const f of ["beds/AdtPanel.tsx","beds/BedBoard.tsx"]){const s=read("apps/web/components/"+f);assert.match(s,/<PaymentWait /);assert.doesNotMatch(s,/forceEmergencyOverride/);}
});
test("a transfer is not a release, and a plain discharge is no urgent transfer",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/facility/BedOccupancyJdbc.java");
 assert.match(java,/RELEASE_REASONS=Set\.of\("DISCHARGED","ASSIGNED_IN_ERROR","DECEASED"\)/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/facility/AdtWorkflowJdbc.java"),/elsewhere\[0\]="TRANSFERRED_OUT"\.equals/);
 const sql=read("services/clinical-core/db/migration/V1321__m04_a_bed_is_never_released_as_a_transfer.sql");
 for(const t of ["medication_dose_records","nursing_ward_check_entries","lab_specimens","imaging_acquisitions","medicuria_longitudinal_events_quarantine"])assert.ok(sql.includes(t),t);
 for(const f of ["beds/BedBoard.tsx","dashboards/doctor/drawn/DoctorInpatients.tsx"])assert.match(read("apps/web/components/"+f),/<NotARelease /);
 assert.doesNotMatch(read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx"),/<option value="TRANSFERRED">/);
});
test("a missing price holds the discharge by default and the cashier always sees it",()=>{
 const s=JSON.parse(read("registers/facility-settings.d/discharge-payment.json")).find(x=>x.key==="discharge_waits_for_unpriced_services");
 assert.equal(s.default,1);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java"),/"discharge_waits_for_unpriced_services"[^;]*?n'ont pas de prix \(1 = oui, 0 = non\)",1,0,1\)/);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/billing/DischargeClearance.java"),/x\.cleared\(\)&&!"CHARGES_TO_BE_PRICED"\.equals\(x\.state\(\)\)/);
});
test("the service and the database read the same rule, on by default",()=>{
 const sql=read("services/clinical-core/db/migration/V1231__m04_discharge_waits_for_the_cashier.sql");
 assert.match(sql,/\('discharge\.payment_before_bed_release', true\)/);
 assert.match(sql,/clinical_workflow_rule_on\(NEW\.tenant_id, NEW\.facility_id, 'discharge\.payment_before_bed_release'\)/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java"),/"discharge\.payment_before_bed_release",true/);
 const settings=JSON.parse(read("registers/facility-settings.d/discharge-payment.json"));
 assert.deepEqual(settings.map(x=>x.key),["workflowRules.discharge.payment_before_bed_release","discharge_release_jobs","discharge_accepts_unverified_transfer","discharge_waits_for_unpriced_services"]);
 for(const [key,file] of [["reception.emergency_visit_bypasses_payment","reception-emergency"],["triage.emergency_handover_same_person","emergency-handover"]]){
  assert.ok(sql.includes(`('${key}', true)`),key);assert.ok(read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java").includes(`"${key}",true)`),key);
  assert.equal(JSON.parse(read(`registers/facility-settings.d/${file}.json`))[0].default,true);
 }
 assert.equal(settings[0].default,true);
});
