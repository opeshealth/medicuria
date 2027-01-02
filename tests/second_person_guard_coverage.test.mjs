// A setting that protects a patient or money is loosened by two people. The services know such a setting by its name or from a list, so a new one with another
// name could escape. This test reads the register and fails for every setting of that kind that no guard covers.
// It fails for yours? Add the key to the guard of its service (first part of this file says where). Only a check that never asked for two people may go into ONE_ADMINISTRATOR.
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync,readdirSync} from "node:fs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const between=(text,from,to)=>{const i=text.indexOf(from);assert.ok(i>=0,from);return text.slice(i,text.indexOf(to,i));};
const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),forms=JSON.parse(read("registers/facility-settings-forms.json"));

const java=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java"),/** V1991 holds the newest wording of the V1666 rule. */v1666=read("services/operations-core/db/migration/V1991__m14_failed_biological_test_stops_the_steriliser.sql");
const wholeModules=new Set([...between(java,"TWO_PERSON=Set.of(",");").matchAll(/"(M\d+)"/g)].map(m=>m[1]));
const always=new Set([...between(java,"TWO_PERSON_KEYS=Set.of(",");").matchAll(/"(M\d+\/\w+)"/g)].map(m=>m[1]));
const named=Object.fromEntries([...between(java,"NAMED_SAFE=Map.ofEntries(",");").matchAll(/Map\.entry\("(\w+)",(\d)L\)/g)].map(m=>[m[1],Number(m[2])]));
const v1590=read("services/clinical-core/db/migration/V1590__m01_m06_m12_the_last_second_person_checks_are_settings.sql");
const looseRules=new Set([...between(v1590,"CREATE FUNCTION clinical_workflow_rule_loose","$p$;").matchAll(/'([a-z_.]+)'/g)].map(m=>m[1]));
const choices=[...between(v1590,"CREATE FUNCTION clinical_second_person_flags","$p$;").matchAll(/\('([\w.]+)'(?:::text)?, '(\w+)'(?:::text)?, '(\w+)'/g)].map(m=>({key:m[1],table:m[2],column:m[3]}));

const sources=(service,folder,suffix)=>{const base="services/"+service+"/"+folder;return readdirSync(new URL("../"+base,import.meta.url),{recursive:true}).filter(f=>String(f).endsWith(suffix)).map(f=>read(base+"/"+String(f).replaceAll("\\","/"))).join("\n");};
/** Services where every change of a setting has its own second-person step: the place that holds it, and words that must stay there. */
const WHOLE={
 "referrals-core":["services/referrals-core/src/main/java/org/medicuria/referrals/ReferralRegisterStore.java",/register_setting_changes/],
 "portal-core (M18)":["services/portal-core/db/migration/V1573__m18_portal_settings_by_one_person_is_a_setting.sql",/CREATE TRIGGER/],
 "pharmacy-core":["services/pharmacy-core/db/migration/V1582__m13_second_person_is_a_setting.sql",/CREATE TRIGGER/],
 "insurance-core":["services/insurance-core/db/migration/V538__m20_register_setting_two_person.sql",/register_setting_changes/],

 "clinical-content-core":["services/clinical-content-core/db/migration/V564__m30_clinical_content_second_person_is_a_setting.sql",/CREATE TRIGGER governance_settings_off_needs_two/],
 "offline-sync-core":["services/offline-sync-core/db/migration/V009__m38_offline_work_by_one_person_is_a_setting.sql",/CREATE TRIGGER facility_settings_off_needs_two/],
 "reliability-core":["services/reliability-core/db/migration/V612__m40_backup_and_recovery_steps_by_one_person_are_settings.sql",/CREATE TRIGGER facility_settings_off_needs_two/],
 "integration-management-core":["services/integration-management-core/db/migration/V405__m35_second_person_of_connections_is_a_setting.sql",/CREATE TRIGGER facility_settings_off_needs_two/],
 "cell-lifecycle-core":["services/cell-lifecycle-core/db/migration/V006__m39_second_person_of_installations_is_a_setting.sql",/CREATE TRIGGER facility_settings_off_needs_two/],
 "staff-signin":["services/staff-signin/db/migration/V434__admin_settings_changes.sql",/settings_second_person_required/]};
/** Services that name each guarded setting: the migration in which the key must stand. */
const NAMED_IN={
 "nutrition-core":["V018__m26_fewer_people_needs_two.sql"],"specialty-core":["V114__m17_one_person_again_needs_two.sql"],"programmes-core":["V110","V111"],
 "hr-payroll-core":["V009","V1520","V1562","V1563","V1564","V1565","V1566","V1567"],"analytics-core":["V016","V017"],"privacy-core":["V013","V014"]};
const migrations=service=>{const base="services/"+service+"/db/migration";return readdirSync(new URL("../"+base,import.meta.url)).filter(f=>NAMED_IN[service].some(n=>f.startsWith(n))).map(f=>read(base+"/"+f)).join("\n");};
/** Clinical settings with a step of their own: proposed by one person and decided by another. */
const hrOffNeedsTwo=read("services/hr-payroll-core/db/migration/V1567__m24_switching_a_check_off_needs_two.sql");
const OWN_STEP={"m04.wards.isolationWarning":"POST .../{version}/decision (another person)","m04.wards.cleanBeforeReuse":"POST .../{version}/decision (another person)",
 "emergency.settings_two_person":"/emergency/settings","m09.witness.bedsidePin":"/medication-administration-policies"};
/** Safety checks that one administrator switches, with a reason, in the audit log (AGENTS.md section 4). None of them says who may do a step. */
const ONE_ADMINISTRATOR=new Set(["m03.emergency.arrivalAlert","m03.triage.reassessmentAlert","workflowRules.triage.first_look_before_call","workflowRules.triage.triage_before_consultation",
 "workflowRules.triage.signed_assessment_before_consultation","workflowRules.note.registration_before_signing","observation.device_readings_must_be_verified","workflowRules.prescription.allergies_read_before_signing",
 "workflowRules.medication.dose_batch_and_expiry","workflowRules.lab.critical_tells_responsible_doctor","workflowRules.lab.critical_tells_ward_nurses","m12.workflow.arrivalQuestionsRequired","m12.workflow.vettingRequired",
 "theatre_readiness_check","cssd_daily_test_required","theatre_team_before_entry","theatre_first_count_before_incision","theatre_medicine_allergy_tick","receipt_quarantine_on_receipt","recall_answers_required_to_close",
 // Off gives no level at all, on shows that the hospital has not confirmed its list: neither takes away an approval of two people.
 "workflowRules.triage.standard_levels_until_confirmed","transport_handover_check","accept_daily_allergy_news"]);
/** The words match, the meaning does not: no rule about who does a step. */
const OTHER_MEANING=new Set(["theatre_consent_exception_confirm_hours","expense_cashier_can_list","m01.registration.patientSearchesPerMinute","department_head_decides_swaps","m10.doctor.mayReportIncidents",
 "m02.followUps.reasonLookbackDays","m37.roleEscalationTarget","min_rest_hours",
 // A pick of jobs narrows who may be the second person; it never removes that person, and the widest pick is the one that ships.
 "programmes.secondJobs"]);

const NAME=/second_?(person|check|reader|review)|(single|one|same|two)_?(person|people)|separate_people|by_other|own_?(proposal|result|posted)|_people$|two_signatures|unverified/i;
const LABEL=/another person|second person|same person|one person|other people|two people|someone else|themselves|their own/i;
const safety=new Set([...forms.safety,...forms.safetyWhenOn]);
const guarded=s=>{
 const k=s.key,o=s.ownerService;
 if(o==="operations-core")return wholeModules.has(s.module)||always.has(s.module+"/"+(s.serviceKey??k))||k in named||/second_person$|_person_allowed$/.test(k);
 if(k.startsWith("workflowRules."))return /(second_person|second_check|second_reader|second_review_required)$/.test(k)||looseRules.has(k.slice(14));
 if(o==="clinical-core")return choices.some(c=>c.key===k)||(k in OWN_STEP&&s.writeApi.includes(OWN_STEP[k]));
 if(WHOLE[o])return WHOLE[o][1].test(read(WHOLE[o][0]));
 // Human resources: the database guard of V1567 knows every *_second_person_required setting by the end of its name, so a new one is held without being named.
 if(o==="hr-payroll-core"&&k.endsWith("_second_person_required")&&hrOffNeedsTwo.includes("right(NEW.setting_key,23)<>'_second_person_required'")&&hrOffNeedsTwo.includes("CREATE TRIGGER facility_settings_off_needs_two BEFORE INSERT OR UPDATE ON medicuria_hr.facility_settings"))return true;
 return NAMED_IN[o]?migrations(o).includes(k.replace(/^programmes\./,"").replace("m17.specialty.onePersonSwitchesOn","one_person")):false;
};
test("every setting that protects a patient or money is loosened by two people",()=>{
 const free=settings.filter(s=>safety.has(s.key)||NAME.test(s.key)||LABEL.test(s.labelEn)).filter(s=>!ONE_ADMINISTRATOR.has(s.key)&&!OTHER_MEANING.has(s.key)&&!guarded(s));
 assert.deepEqual(free.map(s=>s.ownerService+" "+s.key),[],"no guard asks for a second person");
});
test("the lists of this test name only settings that exist and that no guard covers",()=>{
 const byKey=new Map(settings.map(s=>[s.key,s]));
 for(const k of ONE_ADMINISTRATOR){assert.ok(byKey.has(k),k+" is not in the register");assert.ok(!guarded(byKey.get(k)),k+" is guarded now: remove it here");}
 for(const k of [...ONE_ADMINISTRATOR])assert.doesNotMatch(k,/second_?person|single_person|one_?person/i,k+" is about who does a step");
 for(const k of [...OTHER_MEANING,...Object.keys(OWN_STEP)])assert.ok(byKey.has(k),k+" is not in the register");
});
test("the operations service and its database name the same settings",()=>{
 for(const safe of [0,1]){
  const list=[...v1666.matchAll(new RegExp("setting_key IN\\(([^)]*)\\) THEN '"+safe+"'","g"))].flatMap(m=>[...m[1].matchAll(/'(\w+)'/g)].map(x=>x[1]));
  assert.deepEqual(list.sort(),Object.keys(named).filter(k=>named[k]===safe).sort());
 }
 for(const [,m,k] of between(v1666,"every_change boolean","base bigint").matchAll(/\('(M\d+)','(\w+)'\)/g))assert.ok(always.has(m+"/"+k),k);
 for(const k of ["staff_app_download","two_signatures_above_minor"])assert.ok(between(v1666,"every_change boolean","base bigint").includes(k),k);
});
test("each choice of a department is guarded in the service too, before the row is written",()=>{
 assert.ok(choices.length>=17);
 const code=sources("clinical-core","src/main/java",".java");
 for(const c of choices){
  assert.ok(settings.some(s=>s.key===c.key&&s.approval==="two-person"),c.key+" is marked in the register");
  assert.ok(code.includes('"'+c.key+'"'),c.key+" is asked for in Java (WorkflowRules.choiceWaits); without it the page shows an error instead of a wish");
 }
 for(const k of looseRules)assert.ok(read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java").includes('"'+k+'".equals(key)'),k);
});
