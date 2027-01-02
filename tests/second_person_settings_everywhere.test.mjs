// The last second-person rules are settings: health programmes (V111), offline work (V009), clinical content (V564), audit reviews (V012), nursing tasks
// (V1660) and swaps of shifts (V1580). Source-level; the PostgreSQL rules are in the PG tests of each service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const list=f=>{const d=JSON.parse(read("registers/facility-settings.d/"+f));return Array.isArray(d)?d:d.settings;};
const setting=(f,key)=>{const s=list(f).find(x=>x.key===key);assert.ok(s,key);for(const k of ["labelEn","labelFr","helpEn","helpFr","basis"])assert.ok(s[k],key+" "+k);return s;};
const sql=(service,file)=>read(`services/${service}/db/migration/${file}`),java=p=>read("services/"+p);

test("health programmes: sharing and complaints, switched off by two people, stamped on the record",()=>{
 const v=sql("programmes-core","V111__programme_sharing_and_complaints_by_one_person_are_settings.sql"),code=java("programmes-core/src/main/java/org/medicuria/programmes/FacilitySettings.java");
 for(const key of ["sharing_second_person_required","grievance_second_person_required"]){
  const s=setting("programmes.json","programmes."+key);assert.equal(s.default,1);assert.equal(s.approval,"two-person");
  assert.ok(v.includes("'"+key+"'"));assert.ok(code.includes('"'+key+'"'));
 }
 for(const t of ["connections","sharing_policies","dataset_switches","mapping_versions","report_routes","exchange_exceptions","identity_links","sur_report_revisions","uhc_adapters"])assert.match(v,new RegExp(`CREATE TRIGGER z_${t}_stamp BEFORE INSERT OR UPDATE`),t);
});
test("offline work: four rules; never alone for one's own device",()=>{
 const v=sql("offline-sync-core","V009__m38_offline_work_by_one_person_is_a_setting.sql"),code=java("offline-sync-core/src/main/java/org/medicuria/offline/FacilitySettings.java");
 for(const key of ["rules","device","entry","move"].map(x=>x+"_second_person_required")){assert.equal(setting("unhardcode.json",key).default,1);assert.ok(v.includes(`stamp_single_person('${key}'`),key);assert.ok(code.includes('"'+key+'"'));}
 assert.match(v,/single_person_allowed AND verified_by<>bound_user/);
});
test("clinical content: two rules, on as shipped, in the form and the service",()=>{
 const v=sql("clinical-content-core","V564__m30_clinical_content_second_person_is_a_setting.sql"),form=read("apps/web/components/facility-configuration/GovernanceSettingsForm.tsx");
 for(const [key,column] of [["contentSecondPerson","content_second_person"],["packageSecondPerson","package_second_person"]]){assert.equal(setting("who-decides.json","m30."+key).default,true);assert.match(v,new RegExp(column+" boolean NOT NULL DEFAULT true"));assert.ok(form.includes(key),key);}
});
test("audit: a pick of jobs narrows who reviews, the second person stays",()=>{
 const s=setting("audit-activity-log.json","m34.audit.reviewJobs"),v=sql("audit-core","V012__m34_who_reviews_exports_holds_and_retention.sql"),store=java("audit-core/src/main/java/org/medicuria/auditcore/AuditStore.java");
 assert.equal(s.default,"BY_RIGHT");
 for(const t of ["export_requests","retention_holds","retention_reviews"])assert.match(v,new RegExp(`CREATE TRIGGER ${t}_review_jobs BEFORE INSERT OR UPDATE`),t);
 assert.equal(store.match(/ReviewJobs\.actingAs\(/g).length,3);assert.match(store,/independent_checker_required/);
});
test("nursing tasks: the check by another person is a protected rule, on as shipped",()=>{
 const key="nursing.task_verification_second_person",v=sql("clinical-core","V1660__m10_who_checks_a_nursing_task_is_a_setting.sql");
 assert.equal(setting("ward-rules-by-one-person.json","workflowRules."+key).default,true);
 assert.ok(java("clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java").includes(`("${key}",true)`));
 assert.match(java("clinical-core/src/main/java/org/medicuria/nursing/NursingTaskJdbc.java"),/WorkflowRule\.NURSING_TASK_VERIFICATION_SECOND_PERSON\)\)throw new Refused\("independent_verification_required"\)/);
 assert.match(v,/verified_by <> outcome_by OR single_person_check/);assert.match(v,/NOT clinical_workflow_rule_on\(NEW\.tenant_id, NEW\.facility_id/);
});
test("swaps of shifts follow the roster rule and are never decided by somebody who takes part",()=>{
 const v=sql("hr-payroll-core","V1580__m24_swap_of_shifts_follows_the_roster_rule.sql"),time=java("hr-payroll-core/src/main/java/org/medicuria/hr/TimeService.java");
 assert.match(v,/one_person_rule\('roster_second_person_required','requested_by','decided_by'\)/);assert.match(v,/p_row->>'colleague_staff_id'/);
 assert.match(time,/HrLimits\.alone\(db,a,"roster_swap_requests"/);
});
test("new pay rules take the hours of a working month from the setting when they do not say them",()=>{
 assert.match(java("hr-payroll-core/src/main/java/org/medicuria/hr/PayrollService.java"),/rules\.put\("monthlyHours",/);
 assert.doesNotMatch(read("apps/web/components/hr/pay/data.ts"),/monthlyHours:/);
});
test("sharing, backups, links with other systems and installations: on as shipped, stamped on the row, switched off by two people",()=>{
 const SETS=[["privacy-second-person.json","privacy-core","V014__m32_sharing_and_keeping_periods_by_one_person_are_settings.sql","privacy/PersonRules.java",["disclosure_review","retention_policy"]],
  ["reliability-second-person.json","reliability-core","V612__m40_backup_and_recovery_steps_by_one_person_are_settings.sql","reliability/FacilitySettings.java",["backup_check","restore","recovery_start","recovery_reopen"]],
  ["integration-second-person.json","integration-management-core","V405__m35_second_person_of_connections_is_a_setting.sql","integrationmanagement/IntegrationStore.java",["partner","api_publish","mapping","message_review","replay_review","event_type","dead_letter"]],
  ["fleet-second-person.json","cell-lifecycle-core","V006__m39_second_person_of_installations_is_a_setting.sql","fleet/FacilitySettings.java",["installation_request","installation_check","installation_config","release","installation_move"]]];
 for(const [file,service,migration,code,keys] of SETS){
  const v=sql(service,migration),src=java(service+"/src/main/java/org/medicuria/"+code);
  for(const k of keys){const key=k+"_needs_second_person",s=setting(file,key);assert.equal(s.default,1);assert.equal(s.approval,"two-person");assert.ok(v.includes("'"+key+"'"),key);assert.ok(src.includes('"'+key+'"'),key);}
  if(service!=="privacy-core")assert.match(v,/CREATE TRIGGER facility_settings_off_needs_two/,service);
 }
 // Never a choice: an erasure, the access of an application, the receipt of a fence.
 assert.match(java("privacy-core/src/main/java/org/medicuria/privacy/PersonRules.java"),/Never here[^*]*erasure/);
 assert.match(java("cell-lifecycle-core/src/main/java/org/medicuria/fleet/CellFenceService.java"),/must_be_independent/);
});
test("every setting of the hospital stands under a topic, and each topic is used",()=>{
 const topics=JSON.parse(read("registers/facility-settings-topics.json")).topics,left=[];
 const shown=new Map(JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")).map(s=>[s.key,s]));
 for(const f of readdirSync(new URL("../registers/facility-settings.d/",import.meta.url)).filter(x=>x.endsWith(".json")))for(const s of list(f))shown.set(s.key,s);
 for(const s of shown.values())if(!(topics[s.module]??[]).some(t=>new RegExp(t.match).test(s.key.replace(/^m\d\d\./,""))))left.push(s.key);
 assert.deepEqual(left,[]);
 for(const l of Object.values(topics))for(const t of l)assert.ok(t.en&&t.fr&&t.match);
});
