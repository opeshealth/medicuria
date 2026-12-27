// Rules that were fixed in code and differ between hospitals are settings (26 December 2026). Each ships as the service always behaved. Static checks over
// database, services, contracts and register. Nothing here runs PostgreSQL, Java or a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const CLI="services/clinical-core/",OPS="services/operations-core/",CJ=CLI+"src/main/java/org/medicuria/",OJ=OPS+"src/main/java/org/medicuria/operations/";
const register=JSON.parse(read("registers/facility-settings.d/rules-that-were-fixed.json")),entry=k=>register.find(s=>s.key===k);
// Setting, migration, table column that carries the rule in force, audit action, service that decides.
const PEOPLE=[
 ["M19","discount_needs_second_person","V1660__m19_discount_by_one_person_is_a_setting","discount_single_person_allowed","DISCOUNT_DECIDED_WITHOUT_SECOND_PERSON","billing/BillingService.java"],
 ["M19","price_needs_second_person","V1661__m19_price_by_one_person_is_a_setting","single_person_allowed","PRICE_DECIDED_WITHOUT_SECOND_PERSON","billing/BillingConfigService.java"],
 ["M22","adjustment_needs_second_person","V1662__m22_adjustment_by_one_person_is_a_setting","single_person_allowed","STOCK_ADJUSTMENT_DECIDED_WITHOUT_SECOND_PERSON","StockControlService.java"],
 ["M22","medicine_request_needs_second_person","V1663__m22_medicine_request_by_one_person_is_a_setting","single_person_allowed","STOCK_MEDICINE_REQUEST_DECIDED_WITHOUT_SECOND_PERSON","MedicineRequestService.java"],
 ["M19","invoice_issue_needs_second_person","V1664__m19_invoice_issued_by_one_person_is_a_setting","single_person_allowed","INVOICE_ISSUED_WITHOUT_SECOND_PERSON","billing/BillingService.java"],
 ["M19","billing_setup_needs_second_person","V1665__m19_setup_by_one_person_is_a_setting","single_person_allowed","BILLING_SETUP_DECIDED_WITHOUT_SECOND_PERSON","billing/BillingConfigService.java"]];
// Clinical rules: key, enum constant, migration, service that decides, audit line of a decision by one person.
const CLINICAL=[
 ["registration.identity_second_person","REGISTRATION_IDENTITY_SECOND_PERSON","V1543__m01_identity_by_one_person_is_a_setting","registration/PatientIdentityJdbc.java","patient.identity_verified_one_person"],
 ["triage.priority_policy_second_person","TRIAGE_PRIORITY_POLICY_SECOND_PERSON","V1542__m03_priority_policy_by_one_person_is_a_setting","triage/TriageAcuityPolicyJdbc.java","settings.acuity_policy_one_person"],
 ["medication.lists_second_person","MEDICATION_LISTS_SECOND_PERSON","V1541__m08_m12_lists_by_one_person_are_a_setting","medication/MedicationConfig.java","medication.config.one_person"],
 ["imaging.lists_second_person","IMAGING_LISTS_SECOND_PERSON","V1541__m08_m12_lists_by_one_person_are_a_setting","imaging/ImagingJdbc.java","m12.config.one_person"]];

test("the settings page offers every one of these settings, in both languages, with the value the services always used",()=>{
 assert.deepEqual(register.map(s=>[s.key,s.default]),[["m03.queueDisplay.callShownMinutes",15],["workflowRules.registration.merge_second_person",true],...PEOPLE.map(p=>[p[1],1]),...CLINICAL.map(c=>["workflowRules."+c[0],true]),
  ["m03.consultation.visitReuseHours",null],["statistics.outcomeLateHours",48],["statistics.orderOverdueDays",7],["m04.wards.shiftPlanDays",14],["visitor_pass_max_hours",24]]);
 for(const s of register)for(const f of ["labelEn","labelFr","helpEn","helpFr","basis"])assert.ok(s[f]?.trim(),s.key+" "+f);
 const page=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),keys=JSON.stringify(page);
 for(const s of register)assert.ok(keys.includes('"'+s.key+'"'),s.key+" is not on the page: run tools/build_facility_settings.py");
});
test("the operations service ships the same default and the same words as the register",()=>{
 const java=read(OJ+"FacilitySettings.java");
 // The register says the two answers as "1 = yes, 0 = no: …"; the service says the same in a sentence.
 const plain=label=>label.replace(/ \(1 = (?:yes, 0 = no|oui, 0 = non)\)$/,"").replace(/ \(1 = yes, 0 = no: (.*)\)$/," (if not, $1)").replace(/ \(1 = oui, 0 = non : (.*)\)$/," (sinon, $1)");
 for(const [module,key] of PEOPLE){
  const at=java.indexOf('SettingSpec.number("'+key+'"');assert.ok(at>0,key);
  const spec=java.slice(at,java.indexOf("0,1)",at)+4);
  assert.match(spec,/,1,0,1\)$/,key);assert.ok(spec.includes('"'+plain(entry(key).labelEn)+'"')&&spec.includes('"'+plain(entry(key).labelFr)+'"'),key);assert.equal(entry(key).module,module);
 }
});
test("the database stamps the rule in force itself, before the guard, and the check reads the stamp",()=>{
 for(const [module,key,file,column] of PEOPLE){
  const sql=read(OPS+"db/migration/"+file+".sql");
  assert.ok(sql.includes("'"+module+"','"+key+"',1)=0"),key+": the default of the database is 1 too");
  assert.match(sql,/IF TG_OP='INSERT' THEN NEW\.\w+:=false;/,key);assert.ok(sql.includes("NEW."+column+":=OLD."+column),key+": a writer cannot send the stamp");
  assert.match(sql,/CREATE TRIGGER a_\w+ BEFORE INSERT OR UPDATE/,key);assert.ok(sql.includes("OR "+column+")"),key+": the check stays");
  assert.match(sql,/REVOKE ALL ON FUNCTION [^;]+ FROM PUBLIC;/);assert.ok(!/GRANT|DISABLE|NO FORCE/.test(sql),key);
 }
 assert.match(read(OPS+"db/migration/"+PEOPLE[0][2]+".sql"),/discount_approved_by<>created_by OR discount_applied_single_allowed/);
 assert.match(read(OPS+"db/migration/"+PEOPLE[1][2]+".sql"),/TG_TABLE_NAME='m19_tariff_prices' AND COALESCE/,"no other billing setup is decided by one person");
});
test("the shared guards keep every line they had",()=>{
 const body=(sql,name)=>{const at=sql.indexOf("FUNCTION medicuria_operations."+name+"()");return sql.slice(at,sql.indexOf("$;",at)+2);};
 const kept=(before,after,changed)=>{const now=after.split("\n");assert.deepEqual(before.split("\n").filter(l=>!now.includes(l)).length,changed);};
 const mig=n=>read(OPS+"db/migration/"+n),undo=n=>read(OPS+"db/undo/"+n);
 const charge=body(mig("V1330__m19_cancelled_services_and_refund_corrections.sql"),"m19_charge_guard"),config=body(mig("V1411__m19_price_change_decided.sql"),"m19_config_guard");
 kept(charge,body(mig(PEOPLE[0][2]+".sql"),"m19_charge_guard"),2);kept(config,body(mig(PEOPLE[1][2]+".sql"),"m19_config_guard"),1);
 assert.equal(body(undo(PEOPLE[0][2].replace("V","U")+".sql"),"m19_charge_guard"),charge);assert.equal(body(undo(PEOPLE[1][2].replace("V","U")+".sql"),"m19_config_guard"),config);
});
test("the service asks the setting, and a decision by one person is a line of its own in the audit",()=>{
 for(const [,key,,,action,file] of PEOPLE){
  const java=read(OJ+file);assert.ok(java.includes('"'+key+'"'),key);assert.ok(java.includes('"'+action+'"'),action);assert.ok(action.length<=64);
 }
 assert.match(read(OJ+"StockControlService.java"),/if\(alone\)auditRow\(/);assert.match(read(OJ+"MedicineRequestService.java"),/if \(alone\) requests\.auditRow\(/);
 const approvals=read(OJ+"billing/M19ApprovalsSource.java");
 for(const [k,n] of [["discount_needs_second_person",1],["price_needs_second_person",1]])assert.equal(approvals.split('"'+k+'"').length-1,n,"the own request waits in Approvals when one person may decide");
});
test("joining two records: the rule is on, stamped on the decision, and the history names a decision by one person",()=>{
 const rule=read(CJ+"workflowrules/WorkflowRule.java"),java=read(CJ+"registration/PatientIdentityJdbc.java"),sql=read(CLI+"db/migration/V1540__m01_merge_by_one_person_is_a_setting.sql");
 assert.match(rule,/REGISTRATION_MERGE_SECOND_PERSON\("registration\.merge_second_person",true\)/);assert.match(sql,/\('registration\.merge_second_person', true, 100000\)/);
 assert.match(java,/if\(alone&&WorkflowRules\.on\(c,a,WorkflowRule\.REGISTRATION_MERGE_SECOND_PERSON\)\)throw new Refused\("maker_checker_same_person"\)/);
 assert.match(java,/"one-person:"\+requestId/);assert.equal(java.split("kind,reasonCode,evidence,target").length-1,3,"replay, approval and refusal");
 assert.match(sql,/NEW\.single_person_allowed := OLD\.single_person_allowed;/);assert.match(sql,/decided_by <> requested_by OR single_person_allowed\)/);
 assert.match(read(CJ+"registration/PatientMergeReversal.java"),/maker_checker_same_person/,"taking a joining back keeps two people");
});
test("a call is shown for the hospital's minutes everywhere, and 15 without a choice",()=>{
 const java=read(CJ+"triage/QueueCalls.java");
 assert.match(read(CJ+"triage/ArrivalOption.java"),/CALL_SHOWN_MINUTES\("callShownMinutes",1,120,15\)/);assert.match(java,/SHOWN=Duration\.ofMinutes\(15\)/);
 assert.ok(!java.includes("minus(SHOWN)"));assert.match(read(CJ+"triage/QueueCallRelay.java"),/p\.get\("shownMinutes"\) instanceof Number m\?Duration\.ofMinutes\(m\.longValue\(\)\):QueueCalls\.SHOWN/);
 assert.equal(entry("m03.queueDisplay.callShownMinutes").web.write.fixed.setting,"CALL_SHOWN_MINUTES");assert.match(read("contracts/openapi/medicuria-m03-arrival-identify-v1.yaml"),/callShownMinutes: \{type: integer, minimum: 1, maximum: 120, default: 15/);
});
test("the clinical lists, the priorities and the identity: on by default, stamped by the database, said in the audit",()=>{
 const rules=read(CJ+"workflowrules/WorkflowRule.java");
 for(const [key,constant,file,service,action] of CLINICAL){
  const sql=read(CLI+"db/migration/"+file+".sql"),java=read(CJ+service),services=java+read(CJ+"medication/MedicationJdbc.java");
  assert.ok(rules.includes(constant+'("'+key+'",true)'),key);assert.ok(sql.includes("('"+key+"', true, 10000"),key);assert.ok(sql.includes("clinical_workflow_rule_on("),key);
  assert.ok(java.includes("WorkflowRule."+constant),key);assert.ok(services.includes('"'+action+'"'),action);assert.match(action,/^[a-z][a-z0-9_.:-]{2,63}$/);
  assert.ok(existsSync(new URL("../"+CLI+"db/undo/"+file.replace("V","U")+".sql",import.meta.url)),file);assert.ok(!/GRANT |DISABLE|NO FORCE/.test(sql),key);
  assert.ok(sql.includes("'"+key+"'")&&(sql.match(/NEW\.single_person_allowed := /g)??[]).length>=2,key+": a writer cannot send the stamp");
 }
});
test("the shared clinical guards keep every line, and the archive connection keeps two people",()=>{
 const body=(sql,name)=>{const at=sql.indexOf("FUNCTION "+name+"()");return sql.slice(at,sql.indexOf("$guard$;",at));},mig=n=>read(CLI+"db/migration/"+n);
 const now=mig(CLINICAL[2][2]+".sql"),undo=read(CLI+"db/undo/"+CLINICAL[2][2].replace("V","U")+".sql");
 const safety=body(mig("V051__platform_patient_safety_state.sql"),"safety_governed_config_guard");
 assert.equal(safety.split("\n").filter(l=>!body(now,"safety_governed_config_guard").includes(l)).length,1,"one line of the V051 guard is wider, for the medicines table only");
 assert.equal(body(undo,"safety_governed_config_guard"),safety);assert.match(now,/TG_TABLE_NAME = 'medication_governed_config' AND COALESCE/);
 assert.match(now,/NEW\.config_kind <> 'PACS_CONNECTION' AND NOT clinical_workflow_rule_on/);
 // Since V1590 the archive connection has its own rule, never the one of the lists.
 assert.match(read(CJ+"imaging/ImagingJdbc.java"),/"PACS_CONNECTION"\.equals\(cfg\.get\("configKind"\)\)\?WorkflowRule\.IMAGING_ARCHIVE_SECOND_PERSON:WorkflowRule\.IMAGING_LISTS_SECOND_PERSON/);
 // One person verified: another service is never told of a second person.
 assert.match(read(CJ+"registration/PatientIdentityProofService.java"),/boolean verified=checked&&!verifier\.equals\(registrar\);\n   if\(!verified\)verifier=null;/);
});
test("the hours and days: the service, the database and the register say the same default",()=>{
 const option=read(CJ+"triage/ArrivalOption.java"),reads=read(CJ+"triage/api/ArrivalSettingReads.java"),contract=read("contracts/openapi/medicuria-m03-arrival-identify-v1.yaml");
 assert.match(option,/VISIT_REUSE_HOURS\("visitReuseHours",0,720,null\)/);assert.match(option,/OUTCOME_LATE_HOURS\("outcomeLateHours",1,720,48\)/);assert.match(option,/ORDER_OVERDUE_DAYS\("orderOverdueDays",1,365,7\)/);
 assert.match(reads,/latest\("outcomeLateHours",48\)/);assert.match(reads,/latest\("orderOverdueDays",7\)/);
 for(const [key,name,field] of [["m03.consultation.visitReuseHours","VISIT_REUSE_HOURS","visitReuseHours"],["statistics.outcomeLateHours","OUTCOME_LATE_HOURS","outcomeLateHours"],["statistics.orderOverdueDays","ORDER_OVERDUE_DAYS","orderOverdueDays"]]){
  assert.equal(entry(key).web.write.fixed.setting,name);assert.equal(entry(key).web.valuePath,field);assert.ok(contract.includes(name+",")&&contract.includes(field+":"),key);
 }
 assert.match(read(CJ+"longitudinal/ConsultationVisitOpener.java"),/chosen\.isPresent\(\)\?Duration\.ofHours\(chosen\.getAsInt\(\)\):reuse/);
 // The count and its list of records use the same limit.
 const list=read(CJ+"statistics/StatRecordsSources.java");assert.equal(list.split("ORDER_OVERDUE_DAYS").length-1,2);assert.equal(list.split("OUTCOME_LATE_HOURS").length-1,1);
 for(const f of ["ClinicalQualityArea","LaboratoryArea","ImagingArea","StatRecordsSources"])assert.doesNotMatch(read(CJ+"statistics/"+f+".java"),/interval '(?:48 hours|7 days)'|ofHours\(48\)/,f);
 assert.match(read(CJ+"wardlist/WardListSettings.java"),/DEFAULT_SHIFT_PLAN_DAYS=14/);assert.match(read(CLI+"db/migration/V1544__m04_shift_planning_days_is_a_setting.sql"),/DEFAULT 14\n CONSTRAINT \w+ CHECK \(shift_plan_days BETWEEN 1 AND 90\)/);
 assert.match(read(CJ+"facility/NurseShiftAssignmentJdbc.java"),/validate\(w,now,Duration\.ofDays\(WardListSettings\.shiftPlanDays\(c,a\)\)\)/);
 const HR="services/hr-payroll-core/";assert.match(read(HR+"src/main/java/org/medicuria/hr/FacilitySettings.java"),/"visitor_pass_max_hours",[^\n]*,24,1,720\)/);
 // The writers of passes may not read the settings, so the limit travels with the list and the forms follow it.
 assert.match(read(HR+"src/main/java/org/medicuria/hr/VisitorService.java"),/"maxHours",FacilitySettings\.number\(FacilitySettings\.current\(db\),"visitor_pass_max_hours"\)/);
 assert.match(read("apps/web/components/gate/GateHome.tsx"),/value:String\(Math\.min\(4,longest\)\),min:1,max:longest/);assert.match(read("apps/web/components/hr/people/forms.ts"),/if\(hours<24\)\{/);
 assert.match(read(HR+"db/migration/V1562__m24_visitor_pass_hours_is_a_setting.sql"),/setting_key='visitor_pass_max_hours'[^;]*\),24\);/);
});
test("each migration has its undo, and what must keep two people did not become a setting",()=>{
 for(const f of [CLI+"db/undo/U1540__m01_merge_by_one_person_is_a_setting.sql",...PEOPLE.map(p=>OPS+"db/undo/"+p[2].replace("V","U")+".sql")])assert.ok(existsSync(new URL("../"+f,import.meta.url)),f);
 const java=read(OJ+"FacilitySettings.java");
 for(const never of ["salary_needs_second_person","leave_needs_second_person"])assert.ok(!java.includes('"'+never+'"'),never);
});
