// lab.validatorJobs: the register, the database, the service, the contract and the pages say the same.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const java="services/clinical-core/src/main/java/org/medicuria/",lab="apps/web/components/lab/";

test("the jobs that validate are a setting, and nobody is picked until the hospital picks",()=>{
 const [setting]=JSON.parse(read("registers/facility-settings.d/lab-validator-jobs.json"));
 assert.deepEqual([setting.key,setting.default,setting.web.valuePath],["lab.validatorJobs",[],"validatorJobs"]);
 const field=setting.web.write.fields.find(f=>f.name==="validatorJobs");
 assert.ok(field.tickOpen&&field.sendEmpty&&field.max===40,"the hospital's own jobs too, and an empty list goes back to the rights");
 for(const job of field.tick)assert.equal(field.optionLabels[job].length,2,job+" in both languages");
});
test("the database stamps the list in force and compares the job with it",()=>{
 const sql=read("services/clinical-core/db/migration/V1644__m11_jobs_that_may_validate_results.sql");
 for(const table of ["lab_result_verifications","lab_reports","lab_sendout_events"]){
  assert.ok(sql.includes(`CREATE TRIGGER a_${table}_validator_jobs BEFORE INSERT ON ${table}`),table);
  assert.ok(sql.includes(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_validator_job CHECK`),table);}
 // With no job picked, the rule of V1178 word for word.
 const rule=t=>t.slice(t.indexOf(" IF NEW.as_supervisor THEN RETURN NEW"),t.indexOf("$guard$;",t.indexOf(" IF NEW.as_supervisor THEN RETURN NEW")));
 const before=rule(read("services/clinical-core/db/migration/V1178__m11_lab_department_work_and_settings.sql"));
 assert.ok(before.length>200);assert.equal(rule(sql),before);assert.equal(rule(read("services/clinical-core/db/undo/U1644__m11_jobs_that_may_validate_results.sql")),before);
});
test("validation, release, correction of a report and the outside result ask the same rule",()=>{
 for(const [file,rights] of [["LabResultService",["lab:verify"]],["LabReportService",["lab:release","lab:amend"]]])for(const right of rights){
  const src=read(java+"laboratory/"+file+".java");
  assert.ok(src.includes(`guardValidator(k, a, "${right}")`)&&src.includes(`requireValidator(c, a, "${right}")`),file+" "+right);assert.ok(src.includes("LabSettingsService.requireRelease(c, a)"));}
 assert.match(read(java+"laboratory/LabSendoutService.java"),/"REVIEWED"\.equals\(kind\) \? LabSettingsService\.requireRelease\(c, a\)/);
 const http=read(java+"laboratory/LabHttpHandler.java");for(const code of ["validator_job_required","self_grant_refused","validator_jobs_without_holder"])assert.ok(http.includes(`case "${code}"`),code);
 const schema=JSON.parse(read("contracts/openapi/medicuria-m11-laboratory-v1.json")).paths["/api/v1/clinical/lab/lab-settings"].post.requestBody.content["application/json"].schema;
 assert.deepEqual([schema.properties.validatorJobs.type,schema.properties.validatorJobs.maxItems,schema.required.includes("validatorJobs")],["array",40,false]);
});
test("the page offers the validating steps to a picked job, and no other step",()=>{
 const viewer=read(lab+"drawn/LabViewer.tsx"),text=read(lab+"lab-text.ts");
 assert.match(viewer,/const VALIDATING=\["lab:verify","lab:release"\];/);
 assert.match(read(lab+"drawn/LabTeamSettings.tsx"),/<ValidatorJobsRow t=\{t\} now=\{now\}/);
 for(const code of ["validator_job_required","self_grant_refused","validator_jobs_without_holder"])assert.equal(text.split(code+":\"").length,3,code+" has words in English and French");
});
test("jobs nobody holds are refused where the identity database can be asked, and the page warns where it cannot",()=>{
 const sql=read("services/identity/db/staff_current_jobs_v1.sql");
 assert.match(sql,/GRANT EXECUTE ON FUNCTION medicuria_identity\.any_job_held\(uuid,uuid,text\[\]\) TO medicuria_identity_grant_feed_reader;/);
 assert.match(sql,/w\.status='ACTIVE' AND w\.expires_at>clock_timestamp\(\)/);
 assert.match(read("services/identity/undo/U_staff_current_jobs_v1.sql"),/DROP FUNCTION IF EXISTS medicuria_identity\.any_job_held/);
 for(const root of ["production/ProductionCompositionRoot","testdeployment/SyntheticTestCompositionRoot"])assert.match(read(java+root+".java"),/withJobHolders\(\(a,jobs\)->\w+\.anyoneHolds\([^)]*\(\)[^;]*a\.facilityId\(\),jobs\)\)|withJobHolders\(\(a,jobs\)->\w+\.anyoneHolds\(a\.facilityId\(\),jobs\)\)/,root);
 assert.match(read(lab+"drawn/LabTeamSettings.tsx"),/validatorJobHoldersChecked===false/);
});
