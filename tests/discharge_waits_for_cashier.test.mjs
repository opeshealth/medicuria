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
 for(const f of ["dashboards/office/OfficeDashboard.tsx","analytics/director/Home.tsx"])assert.match(read("apps/web/components/"+f),/<DischargesWaiting /);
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
test("at night the ward releases an unpaid patient with a reason, in hours the hospital chooses",()=>{
 const night=JSON.parse(read("registers/facility-settings.d/discharge-night-release.json"));
 assert.deepEqual(night.map(x=>[x.key,x.default]),[["discharge_night_release",1],["discharge_night_release_from_hour",20],["discharge_night_release_until_hour",7],["finance_lists_night_releases",1]]);
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 assert.match(java,/"discharge_night_release_from_hour"[^\n]*\n[^\n]*,20,0,23\)/);assert.match(java,/"discharge_night_release_until_hour"[^\n]*\n[^\n]*,7,0,23\)/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/facility/DischargePaymentCheck.java"),/if\(!x\.wardMayRelease\(\)\)throw new BedOccupancyJdbc\.Refused\(NIGHT_CLOSED\)/);
 assert.match(read("services/clinical-core/db/migration/V1393__m01_m04_death_mark_follows_the_facts.sql"),/'NIGHT_RELEASE' OR \(billing_state IS NOT NULL AND reason IS NOT NULL\)/);
 for(const f of ["beds/PaymentWait.tsx","wards-maternity/InpatientRecord.tsx"])assert.match(read("apps/web/components/"+f),/NIGHT_RELEASE/);
 for(const f of ["medicuria-m04-adt-workflow-v1.json","medicuria-m04-bed-occupancy-v1.json"])assert.match(read("contracts/openapi/"+f),/"NIGHT_RELEASE"/);
 assert.match(read("apps/web/lib/clinical/server-message.ts"),/night_release_closed:p\(/);
});
test("the night rule has a switch, and the database checks the hours stamped on the release",()=>{
 const settings=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 for(const k of ["discharge_night_release","finance_lists_night_releases"])assert.match(settings,new RegExp('"'+k+'",[^\\n]*\\n[^\\n]*,1,0,1\\)'));
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/billing/FolioService.java"),/if\(numberSetting\(core,a,"discharge_night_release"\)!=1\|\|!night\(hour,from,until\)\)return Map/);
 // No hours, no night release: an answer without them is not taken as permission.
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/facility/DischargePaymentClearance.java"),/wardMayRelease"\)\)\?Night\.of\(m\.get\("night"\)\):null/);
 const sql=read("services/clinical-core/db/migration/V1397__m04_night_release_hours_on_the_row.sql");
 assert.match(sql,/WHEN basis = 'NIGHT_RELEASE' THEN COALESCE\(/);assert.match(sql,/ELSE false END, false\)/);
});
test("finance reads who left unpaid at night on the list that exists, and the reader sees no other release",()=>{
 const page=read("apps/web/components/billing-and-cashier/DischargesWaiting.tsx");
 assert.match(page,/setLeft\(Array\.isArray\(r\.data\.left\)/);assert.match(page,/setItems\(may&&/); // releasing stays with the jobs that may
 for(const w of ["Owed at leaving","Dû à la sortie","Owed now","Dû maintenant","Allowed by","Autorisé par"])assert.ok(page.includes(w),w);
 assert.match(read("apps/web/components/billing-and-cashier/cx/Accounts.tsx"),/<DischargesWaiting /);
 assert.match(read("services/operations-core/db/source-authority/clinical__m19_inpatient_folios.sql"),/ON discharge_payment_checks FOR SELECT TO medicuria_m19_capture_reader\s+USING \(basis='NIGHT_RELEASE' AND/);
});
test("after a death the round offers only to write down a dose that was already given",()=>{
 const page=read("apps/web/components/nursing/NurseMedicationRound.tsx");
 assert.match(page,/d\.status==="STOPPED"\?<div[^>]*>\{btn\(t\("enterGiven"\),\(\)=>\{openDose\(d\);setAlready\(d\.doseId\);\}/);
 assert.equal(read("apps/web/components/dose-administration/dose-administration-i18n.ts").match(/e_given_after_death:"/g).length,2);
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

test("a service without a price: the words name who can end the wait, never the cashier",()=>{
 for(const lang of ["en","fr"]){
  const row=dischargeStatus({dischargeCleared:false,dischargeState:"CHARGES_TO_BE_PRICED",dischargeSignedAt:"2026-12-25T18:46:34Z"},lang).text,ward=stayPaymentWords({state:"WAITING_FOR_CASHIER",billingState:"CHARGES_TO_BE_PRICED"},lang);
  assert.match(row,lang==="fr"?/^Sortie signée · .*responsable financier.*direction/:/^Discharge signed · .*finance manager.*hospital management/);
  assert.ok(row.endsWith(ward));assert.doesNotMatch(row,/cashier|caisse/i);
 }
});
