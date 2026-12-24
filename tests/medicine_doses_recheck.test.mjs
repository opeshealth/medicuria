// Medicines on the ward, repairs of 23 December 2026 (V1390): which orders make doses, a dose that is too late, the interval after the last dose,
// a new allergy at a reassessment, controlled medicines, and the second person for a dose given without scanning.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseBody} from "../apps/web/lib/medication/medication-bff.mjs";
import {parseBody as parseDose} from "../apps/web/lib/dose-administration/dose-administration-bff.mjs";
import {medicationEntries} from "../apps/web/lib/care-chart/care-chart.mjs";
import {givenDay} from "../apps/web/lib/dose-administration/given-day.mjs";
import {gapMinutes,gapReasonReady,gapWords} from "../apps/web/lib/medication/dose-gap.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const J="services/clinical-core/src/main/java/org/medicuria/",DB="services/clinical-core/db/";
const orders=()=>read(J+"medication/MedicationJdbc.java"),doses=()=>read(J+"medication/MedicationDoses.java"),giving=()=>read(J+"doseadministration/DoseAdministrationJdbc.java");
const sql=()=>read(DB+"migration/V1390__m08_m09_doses_controlled_and_second_person.sql"),grants=()=>read(DB+"runtime-authority/R1390__m08_m09_doses_controlled_and_second_person_runtime_scope.sql");
const id="0f0e0d0c-1111-4222-8333-444455556666",other="0f0e0d0c-1111-4222-8333-444455557777";

test("an order for a patient in a bed is a ward order and gets its doses, also while the discharge is planned",()=>{
 assert.match(orders(),/String kind=category!=null\?category:stay\.inBed\(\)\?"INPATIENT":null;/);
 assert.doesNotMatch(orders(),/stay\.wardOrders\(\)/);
 assert.match(read("apps/web/components/consultation/ConsultationDrawers.tsx"),/patient\.inBed&&rx\.takeHome\?\{category:"DISCHARGE"\}/,"only the tick sends it home");
});
test("the next doses are counted from the last due time, or from the time it was given when that is later, not from now",()=>{
 assert.match(doses(),/SELECT GREATEST\(max\(scheduled_at\),max\(medication_dose_given_at\(tenant_id,dose_id\)\)\) FROM medication_order_doses/);
 assert.match(read(J+"medication/DoseTimes.java"),/Instant courseStart,Instant last,Instant now/);
});
test("a dose that is too late is not called too soon, and the time limits stay",()=>{
 const g=giving();assert.match(g,/plusSeconds\(p\.lateToleranceSeconds\(\)\)\)\)throw new SafetyRefused\("dose_too_late"\)/);
 assert.match(g,/minusSeconds\(p\.earlyToleranceSeconds\(\)\)\)\)throw new SafetyRefused\("outside_time_window"\)/);
 assert.match(read(J+"doseadministration/DoseAdministrationHttpHandler.java"),/"dose_too_late","dose_replaced"/);
 const words=read("apps/web/components/dose-administration/dose-administration-i18n.ts");
 assert.equal((words.match(/e_dose_too_late:"/g)??[]).length,2);assert.match(words,/e_dose_too_late:"[^"]*late[^"]*doctor[^"]*new time/);assert.match(words,/e_dose_too_late:"[^"]*retard[^"]*médecin[^"]*nouvelle heure/);
 const round=read("apps/web/components/nursing/NurseMedicationRound.tsx");assert.match(round,/"dose_too_late"/);
 const mobile=read("apps/workforce-mobile/src/ward/i18n.ts");assert.equal((mobile.match(/dose_too_late:/g)??[]).length,2);
});
test("the doctor gives one new time; it closes the missed dose in the same transaction",()=>{
 const d=doses(),s=sql();
 assert.match(d,/INSERT INTO medication_order_dose_replacements/);assert.match(d,/"medication\.dose\.replace"/);
 assert.match(s,/UNIQUE \(tenant_id, order_id\)/,"one replacement for each order");assert.match(s,/medication_order_dose_replacements_append_only/);
 assert.match(s,/a dose with a new time is closed/);assert.match(s,/FORCE ROW LEVEL SECURITY/);
 assert.match(giving(),/"dose_replaced"/);assert.match(grants(),/GRANT SELECT,INSERT ON medication_order_dose_replacements/);
 const body={commandId:id,ifVersion:2,scheduledTimes:["2026-12-23T10:00:00Z"],replacesDoseId:other};
 assert.deepEqual(parseBody("doses",body),body);
 const full={...body,notGivenConfirmed:true,gapReason:"Pain is severe"};assert.deepEqual(parseBody("doses",full),full);
 for(const bad of [{notGivenConfirmed:false},{notGivenConfirmed:"true"},{gapReason:"x"},{gapReason:"y".repeat(301)}])assert.equal(parseBody("doses",{...body,...bad}),null);
 assert.equal(parseBody("doses",{commandId:id,ifVersion:2,notGivenConfirmed:true}),null,"the words belong to a missed dose");
 assert.equal(parseBody("doses",{...body,scheduledTimes:["2026-12-23T10:00:00Z","2026-12-23T11:00:00Z"]}),null,"one new time only");
 assert.equal(parseBody("doses",{commandId:id,ifVersion:2,replacesDoseId:other}),null,"the doctor gives the time");
 assert.equal(parseBody("doses",{...body,replacesDoseId:"x"}),null);
});
test("the time limit is judged at the time given, not at the time of typing",()=>{
 const g=giving();assert.match(g,/rightTime\(o,p,in\.givenAt\(\)==null\?now:in\.givenAt\(\),in\.alreadyGiven\(\)\)/);assert.doesNotMatch(g,/rightTime\(o,p,now\)/);
 assert.match(g,/"given_in_future"/);assert.match(g,/"given_before_prescription"/);assert.match(sql(),/CHECK \(given_at <= checked_at\)/);
 const c={system:"urn:s",code:"C1"},body={commandId:id,doseId:other,patientId:other,orderVersion:1,identityMethod:"WRISTBAND_SCAN",scanRef:"SCAN-0001",medication:c,doseValue:"1",unit:c,route:c};
 assert.ok(parseDose("check",body),"a phone that sends no time still works");
 assert.equal(parseDose("check",{...body,givenAt:"2026-12-23T10:05:00Z"})?.givenAt,"2026-12-23T10:05:00Z");assert.equal(parseDose("check",{...body,givenAt:"10:05"}),null);
 const round=read("apps/web/components/nursing/NurseMedicationRound.tsx");assert.match(round,/givenAt:occurred\(d\)/);assert.match(round,/enterGiven/);
});
test("a dose really given after the limit is recorded as given late; the stop before giving stays",()=>{
 const g=giving(),s=sql();
 assert.match(g,/if\(alreadyGiven&&/);assert.match(g,/throw new SafetyRefused\("dose_too_late"\)/);
 assert.match(g,/if\(givenLate&&"REALTIME"\.equals\(in\.entryMode\(\)\)\)throw new SafetyRefused\("late_entry_required"\)/,"never without a reason");
 assert.match(g,/"medication\.administer",command,auth,"OK",givenLate\?"given_late":null/,"the audit says so");
 assert.match(s,/CHECK \(right_time = \(given_late IS NOT TRUE\)\)/);assert.doesNotMatch(s,/given_late boolean (NOT NULL|DEFAULT)/,"the running older service does not send it");assert.match(s,/a dose given late is recorded with the time that was stated and checked/);
 assert.match(grants(),/medication_dose_given_late\(uuid,uuid\)/);
 const c={system:"urn:s",code:"C1"},body={commandId:id,doseId:other,patientId:other,orderVersion:1,identityMethod:"WRISTBAND_SCAN",scanRef:"SCAN-0001",medication:c,doseValue:"1",unit:c,route:c};
 const at="2026-12-23T11:20:00Z";assert.equal(parseDose("check",{...body,givenAt:at,alreadyGiven:true})?.alreadyGiven,true);
 for(const bad of [{alreadyGiven:true},{givenAt:at,alreadyGiven:false},{givenAt:at,alreadyGiven:"yes"}])assert.equal(parseDose("check",{...body,...bad}),null,"only with the real time");
 const mar=medicationEntries({patientId:other,doses:[{doseId:id,medicationDisplay:"M",scheduledAt:"2026-12-23T10:00:00Z",status:"ADMINISTERED",late:false,record:{outcome:"ADMINISTERED",occurredAt:at,entryMode:"LATE",givenLate:true}}]},other);
 assert.equal(mar[0].givenLate,true,"the chart");
 for(const [file,key] of [["nursing/nurse-medication-round-i18n.ts","givenLate"],["medication/medication-i18n.ts","givenLate"],["dose-administration/dose-administration-i18n.ts","givenLate"]]){
  const w=read("apps/web/components/"+file);assert.match(w,new RegExp(key+':"Given late"'));assert.match(w,new RegExp(key+':"Donnée? en retard"'));}
 assert.match(read("apps/web/components/nursing/NurseMedicationRound.tsx"),/alreadyGiven:true/);
 const doctor=read("apps/web/components/medication/MedicationWorkbench.tsx");assert.match(doctor,/givenLateAt/);assert.match(doctor,/gapMinutes\(late\.givenAt,late\.nextDoseAt\)/,"the real time");
});
test("a time typed in later belongs to the day nearest to the due time, on the hospital's clock, never in the future",()=>{
 for(const [zone,hours] of [["Africa/Douala",1],["Africa/Nairobi",3],["Africa/Accra",0]]){
  const dayOf=v=>new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(v);
  const at=(day,hhmm)=>new Date(Date.parse(day+"T"+hhmm+":00Z")-hours*3600000).toISOString();
  const day=(hhmm,due,now)=>givenDay(hhmm,due,Date.parse(now),dayOf(Date.parse(now)),dayOf,at);
  assert.equal(day("08:05",at("2026-12-22","08:00"),at("2026-12-23","10:00")),"2026-12-22",zone+": due yesterday, typed in today");
  assert.equal(day("08:05",at("2026-12-20","08:00"),at("2026-12-23","10:00")),"2026-12-20","due three days ago");
  assert.equal(day("23:50",at("2026-12-22","23:45"),at("2026-12-23","00:20")),"2026-12-22","typed in after midnight");
  assert.equal(day("00:05",at("2026-12-22","23:50"),at("2026-12-23","00:20")),"2026-12-23","given after midnight");
  assert.equal(day("23:55",at("2026-12-23","00:10"),at("2026-12-23","00:20")),"2026-12-22","given before midnight, due after it");
  assert.equal(day("00:10",at("2026-12-23","00:15"),at("2026-12-23","00:20")),"2026-12-23");
  assert.equal(day("08:05",at("2026-12-23","08:00"),at("2026-12-23","10:00")),"2026-12-23","an ordinary dose");
  assert.equal(day("09:00",at("2026-12-22","20:00"),at("2026-12-23","08:00")),"2026-12-22","never a future time");
 }
 assert.equal(givenDay("08:05",null,Date.now(),"2026-12-23",()=>null,()=>null),"2026-12-23");
 const round=read("apps/web/components/nursing/NurseMedicationRound.tsx");assert.match(round,/id="mr-day" type="date"/);assert.doesNotMatch(round,/occurredAt:todayAt/);
 // The older pages ask for the full date and time, read on the hospital's clock, not on the clock of the computer.
 assert.match(read("apps/web/components/dose-administration/DoseAdministrationWorkbench.tsx"),/facilityInputToIso\(v,facilityZone\(\)/);
 const words=read("apps/web/components/dose-administration/dose-administration-i18n.ts");
 assert.match(words,/e_dose_replaced:"[^"]*If it was already given, do not give it again; tell the doctor\./);assert.match(words,/e_dose_replaced:"[^"]*ne la donnez pas une nouvelle fois ; prévenez le médecin\./);
});
test("before a new time the doctor confirms the dose was not given and sees the gap to the next dose",()=>{
 const d=doses(),s=sql();assert.match(d,/"not_given_unconfirmed"/);assert.match(d,/"gap_reason_required"/);assert.match(s,/CHECK \(not_given_confirmed\)/);
 const words=read("apps/web/components/medication/medication-i18n.ts");
 assert.doesNotMatch(words,/The first dose was not given in time|n’a pas été donnée à temps/,"no record does not say not given");
 assert.equal((words.match(/notGivenTick:"/g)??[]).length,2);assert.equal((words.match(/gapWarn:"/g)??[]).length,2);
 assert.equal(gapMinutes("2026-12-23T15:30:00Z","2026-12-23T16:00:00Z"),30);assert.equal(gapMinutes("2026-12-23T16:00:00Z","2026-12-23T16:00:00Z"),null);assert.equal(gapMinutes("2026-12-23T16:00:00Z",null),null);
 assert.equal(gapWords(30,false),"30 minutes");assert.equal(gapWords(90,false),"1 hour and 30 minutes");assert.equal(gapWords(121,true),"2 heures et 1 minute");assert.equal(gapWords(360,false),"6 hours");
 assert.ok(gapReasonReady("ok"));assert.ok(!gapReasonReady(" x "));
});
test("a reassessment by hand compares the medicine with a new allergy, as signing does",()=>{
 const o=orders(),at=o.indexOf("private Map<String,Object> reassess(");const body=o.slice(at,o.indexOf("// ----",at));
 assert.match(body,/MedicationAllergyMatch\.find\(/);assert.match(body,/MedicationAllergyMatch\.NOT_ANSWERED/);
 assert.match(sql(),/medication_safety_assessments_match_check/);
 assert.deepEqual(parseBody("reassess",{commandId:id}),{commandId:id});
 assert.deepEqual(parseBody("reassess",{commandId:id,allergyMatchReason:"Tolerated last year"}),{commandId:id,allergyMatchReason:"Tolerated last year"});
 for(const bad of ["","x","y".repeat(301),7])assert.equal(parseBody("reassess",{commandId:id,allergyMatchReason:bad}),null);
 assert.equal(parseBody("asNeededDose",{commandId:id,allergyMatchReason:"Tolerated"}),null);
 assert.match(read("apps/web/components/medication/MedicationWorkbench.tsx"),/md-match-again/);
});
test("a controlled medicine carries its mark and always needs a witness, in the service and in the database",()=>{
 assert.match(doses(),/CONTROLLED_FLAG="CONTROLLED"/);assert.match(doses(),/medication_name_is_controlled\(v\.medication_display\)/);
 assert.match(read(J+"medication/M30Content.java"),/restrictions\.contains\("CONTROLLED"\)/);
 const s=sql();assert.match(s,/a controlled medicine always needs a witness/);
 for(const w of ["morphin","fentanyl","pethidin","methadon","oxycodon"])assert.ok(s.includes("('"+w+"')"),w);
 assert.match(giving(),/alertFlags\(\)\.contains\(CONTROLLED_FLAG\)/);
});
test("the second person for a dose given without scanning is a setting, on by default, stamped on the rows",()=>{
 const key="medication.manual_dose_second_person",s=sql(),setting=JSON.parse(read("registers/facility-settings.d/medication-manual-dose.json"))[0];
 assert.equal(setting.key,"workflowRules."+key);assert.equal(setting.default,true);assert.equal(setting.labelEn,"A second person confirms a dose given without scanning");assert.ok(setting.labelFr);
 assert.match(s,new RegExp("\\('"+key.replace(".","\\.")+"', true\\)"));assert.match(read(J+"workflowrules/WorkflowRule.java"),/"medication\.manual_dose_second_person",true/);
 assert.equal((s.match(/ADD COLUMN manual_second_person_required boolean/g)??[]).length,2,"the check and the dose record");
 assert.match(giving(),/witness=witness\|\|WorkflowRules\.on\(c,a,WorkflowRule\.MEDICATION_MANUAL_DOSE_SECOND_PERSON\)/);
 assert.match(read("apps/web/components/nursing/NurseMedicationRound.tsx"),/manualDoseSecondPerson/);
 // No rule of an earlier release is lost or changed.
 const rules=x=>[...x.slice(x.indexOf("clinical_workflow_rule_catalogue() RETURNS")).matchAll(/^\s*\('([a-z_.]+)', (true|false)\)/gm)].map(m=>m[1]+m[2]);
 const before=rules(read(DB+"migration/V1385__m10_handover_shift_check.sql")),now=rules(s);assert.ok(before.length>20);for(const r of before)assert.ok(now.includes(r),r);assert.equal(now.length,before.length+1);
});
test("a witness at the bedside may work by an approved job; the sign-in service says so and the use is written",()=>{
 const s=sql();assert.match(s,/professional_authority_witness_by_job/);assert.match(s,/person <> NULLIF\(current_setting\('app\.actor_id', true\), ''\)::uuid/);
 assert.match(read(J+"doseadministration/WitnessPinProof.java"),/JOB-/);assert.match(read("services/staff-signin/src/main/java/org/medicuria/signin/SignInServer.java"),/mayWitnessDose/);
 assert.match(grants(),/witness_proof_hash IS NOT NULL/);
});
