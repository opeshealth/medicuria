// Owner decision, 22 December 2026: the readiness check, the transport handover check, the second review of a risky screening and the two consent
// checks are settings a hospital changes. Static checks over database, service, screen and register. Nothing here runs PostgreSQL or a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {errorText} from "../apps/web/lib/surgery-and-theatre/theatre-workflow.ts";
import {imagingMessage} from "../apps/web/lib/imaging/messages.ts";
import {operationsRefusal} from "../apps/web/lib/operations/refusals.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const OPS="services/operations-core/",JAVA=OPS+"src/main/java/org/medicuria/operations/",MIG=OPS+"db/migration/";
const register=f=>JSON.parse(read("registers/facility-settings.d/"+f));

test("the default of each check lets the work go on",()=>{
 const java=read(JAVA+"FacilitySettings.java"),care=register("care-checks.json");
 for(const [k,d] of [["theatre_readiness_check",1],["transport_handover_check",0],["blood_request_consent_required",0]])
  assert.match(java,new RegExp('SettingSpec\\.number\\("'+k+'",[^;]*?\\),?'),k),assert.match(java.slice(java.indexOf('"'+k+'"')),new RegExp('^[^;]*?",'+d+',0,1\\)'),k);
 for(const [k,d] of [["theatre_readiness_check",1],["transport_handover_check",0]]){const s=care.find(x=>x.key===k);assert.equal(s.default,d);assert.ok(s.helpEn&&s.helpFr);assert.equal(s.web.write.mayPath,"canEdit");}
 assert.equal(register("blood-bank-rules.json").find(s=>s.key==="blood_request_consent_required").default,0);
 assert.equal(register("doctor-finishes-alone.json").find(s=>s.key==="referral_consent_required").default,0);
 const imaging=register("imaging-workflow.json");assert.equal(imaging.find(s=>s.key==="m12.workflow.riskyScreeningSecondPerson").default,false);
 for(const s of imaging)assert.notEqual(s.permission,"imaging:settings-admin");
});
test("theatre: the rule is stamped on the case and the database reads the same setting",()=>{
 const sql=read(MIG+"V1328__m14_readiness_check_is_a_setting.sql"),java=read(JAVA+"M14Service.java");
 assert.match(sql,/s\.setting_key='theatre_readiness_check' AND s\.value=to_jsonb\(0\)/);assert.match(sql,/COALESCE\(NEW\.readiness_required,true\)/);
 for(const kept of ["m14_gate_readiness_review_missing","m14_gate_time_out_not_complete","m14_gate_outcome_missing","m14_gate_sign_out_not_complete","m14_gate_handover_missing"])assert.ok(sql.includes(kept),kept);
 assert.match(java,/readiness_required=\?/);assert.match(java,/"READINESS_NOT_REQUIRED"/);assert.match(java,/WorkflowViolation\("m14_readiness_check_required"\)/);
 assert.match(read("apps/web/components/surgery-and-theatre/M14Workbench.tsx"),/withoutCheck:true/);
 assert.match(read("apps/web/components/surgery-and-theatre/M14ConfigPanel.tsx"),/key:"theatre_readiness_check"/);
});
test("transport: the rule is stamped on the trip and the database checks the two references",()=>{
 const sql=read(MIG+"V1329__m25_handover_check_is_a_setting.sql"),java=read(JAVA+"OperationsDomainEffects.java");
 assert.match(sql,/IF EXISTS\(SELECT 1[^;]*?s\.setting_key='transport_handover_check' AND s\.value=to_jsonb\(1\)/);assert.match(register("care-checks.json").find(s=>s.key==="transport_handover_check").basis,/only come from an outside system.*nobody can hand a patient over/);assert.match(sql,/p\.revoked_at IS NULL/);assert.match(sql,/NEW\.transfer_kind='NON_PATIENT'/);
 assert.match(java,/handover_check_required=\?/);assert.match(read(JAVA+"TransportHandoverGuard.java"),/if\(!required\(jdbc,after\)\)return;/);
});
test("imaging: the database stamps the rule in force on each review, and the locked file is the one shipped",()=>{
 const name="V1232__m12_screening_review_rule_stamped.sql",sql=read("services/clinical-core/db/migration/"+name).replaceAll("\r\n","\n");
 assert.match(sql,/ALTER COLUMN risky_screening_second_person SET DEFAULT false/);assert.match(sql,/FUNCTION imaging_risky_screening_second_person[^$]*\$f\$[^$]*LIMIT 1\), false\)/);
 assert.equal(sql.match(/NEW\.second_person_required := imaging_risky_screening_second_person\(/g).length,2);
 assert.ok(read("registers/migration-sha256-lock.json").includes('"'+name+'": "'+createHash("sha256").update(sql).digest("hex")+'"'));
});
test("a refusal says in English and French what is missing and who can do it",()=>{
 assert.match(errorText("m14_readiness_check_required","en"),/theatre nurse/);assert.match(errorText("m14_readiness_check_required","fr"),/infirmier du bloc/);
 for(const c of ["patient_transfer_consent_required","receiving_facility_acceptance_required"]){assert.match(operationsRefusal(c,"en"),/transport supervisor/);assert.match(operationsRefusal(c,"fr"),/responsable du transport/);}
 assert.match(imagingMessage("screening_second_person","en"),/radiologist/);assert.match(imagingMessage("screening_second_person","fr"),/radiologue/);
 assert.match(read("apps/web/components/imaging/ImagingWorkbench.tsx"),/route\.endsWith\("\/screening-review"\)\?"screening_second_person"/);
});
test("the two consent checks have a switch on their settings page",()=>{
 const page=read("apps/web/components/drawn-support/register/RegisterPages.tsx"),s17=read("apps/web/components/drawn-support/register/settings-17.ts");
 assert.match(page,/consent:"blood_request_consent_required"/);assert.match(page,/k:"cons",type:"toggle"/);assert.match(s17,/cons:regIO\(refRead,refWrite,"referral_consent_required","bool"\)/);
});
test("deliveries and repairs: the person who does the step confirms its papers, unless the hospital has a records office for it",()=>{
 const java=read(JAVA+"FacilitySettings.java"),list=register("who-confirms-the-papers.json"),guard=read(JAVA+"RecordsOfficeProof.java"),sql=read(MIG+"V1399__m21_m23_who_confirms_the_papers.sql");
 for(const k of ["delivery_proof_by_records_office","repair_proof_by_records_office"]){
  assert.match(java.slice(java.indexOf('"'+k+'"')),/^[^;]*?",0,0,1\)/);assert.equal(list.find(s=>s.key===k).default,0);assert.ok(guard.includes(k)&&sql.includes("'"+k+"'"),k);
 }
 for(const step of ["RECEIVE","MATCH","COMPLETE_WORK","VERIFY_WORK","RETURN_TO_SERVICE"])assert.ok(guard.includes("|"+step+'"')&&sql.includes("THEN '"+step+"'"),step);
 for(const strict of ["RECORD_CALIBRATION","QUALIFY"])assert.ok(!guard.includes("|"+strict),strict);
 assert.match(sql,/records_office_proof_required:=medicuria_operations\.hospital_setting/);assert.match(sql,/approver_id<>OLD\.created_by/);
});
test("new equipment: the technician's own recorded inspection is enough, unless the hospital has a records office for it",()=>{
 const k="commissioning_proof_by_records_office",java=read(JAVA+"FacilitySettings.java"),guard=read(JAVA+"RecordsOfficeProof.java"),sql=read(MIG+"V1640__m23_who_confirms_the_first_inspection.sql");
 assert.match(java.slice(java.indexOf('"'+k+'"')),/^[^;]*?",0,0,1\)/);assert.equal(register("who-confirms-the-papers.json").find(s=>s.key===k).default,0);
 assert.ok(guard.includes('"M23|ASSET|COMMISSION"')&&guard.includes(k));assert.match(sql,/REGISTERED\|COMMISSIONED' THEN 'COMMISSION'/);assert.ok(sql.includes("step='COMMISSION' THEN '"+k+"'"));
 assert.match(sql,/approver_id<>OLD\.created_by/);
});
test("billing setup offers every posting account the database knows",()=>{
 const known=read(MIG+"V512__m19_expense_accrual_on_approval.sql").match(/CHECK\(role IN\(([^)]*)\)/)[1].match(/[A-Z_]+/g),i18n=read("apps/web/lib/billing-and-cashier/i18n.ts");
 const offered=i18n.match(/name: "role"[^\n]*options: \[([^\]]*)\]/)[1];
 for(const role of known){assert.ok(offered.includes('"'+role+'"'),role);assert.equal(i18n.split('"opt.'+role+'":').length,3,role+" in English and French");}
});
test("mortuary: one attendant may move a body and confirm it, unless the hospital asks for a second person; the database reads the same rule",()=>{
 const java=read(JAVA+"FacilitySettings.java"),store=read(JAVA+"mortuary/MortuaryRegisterStore.java"),sql=read(MIG+"V1401__m27_second_person_for_a_move_is_a_setting.sql"),s=register("mortuary-registers.json").find(x=>x.key==="custody_move_second_person");
 assert.match(java.slice(java.indexOf('"custody_move_second_person"')),/^[^;]*?",0,0,1\)/);assert.equal(s.default,0);assert.ok(s.labelEn&&s.labelFr&&s.labelEn!==s.labelFr);
 assert.match(store,/case "MOVE:CONFIRM"->\{[^}]*"custody_move_second_person"\)==1\)throw new WorkflowViolation\("second_person_required"\)/);
 assert.match(sql,/single_person_allowed:=medicuria_operations\.hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M27','custody_move_second_person',0\)=0/);
 assert.match(sql,/CHECK\(kind<>'MOVE' OR status<>'DONE' OR \(decided_by IS NOT NULL AND \(decided_by<>created_by OR single_person_allowed\)\)\)/);
 // A release is still authorised by another person: that check is not touched.
 assert.equal(store.match(/case "RELEASE:(?:AUTHORISE|REFUSE)"->\{[^}]*second_person_required/g).length,2);
 const app=read("apps/web/components/drawn-support/register/RegisterApp.tsx"),link=read("apps/web/components/drawn-support/register/connect-mortuary.ts");
 assert.match(app,/step\?\.second&&!row\?\.onePerson&&/);assert.match(link,/onePerson:r\.secondPersonRequired===false/);
});
