// A right is added to a job by somebody who does not hold it, and a critical laboratory value can be entered and validated by both service versions.
// The database behaviour is proved in job_roles_postgres.test.mjs and LabPgIntegrationTest.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {mapDbError} from "../apps/web/lib/identity-and-access/grant-admin-service.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const sha=s=>createHash("sha256").update(s).digest("hex");

test("the refusal has its own sentence in English and French on the rights page",()=>{
 const e=mapDbError(new Error("OWN_JOB_RIGHT_FORBIDDEN"));
 assert.deepEqual([e.code,e.status],["own_job_right_forbidden",403]);
 assert.match(read("apps/web/components/identity-and-access/AccessFrame.tsx"),/own_job_right_forbidden:\["You hold this job[^"]+","Vous occupez ce poste[^"]+"\]/);
});
test("both ways to add a right to a job ask for another person, and every installation applies the file",()=>{
 const name="job_rights_second_person_v1",sql=read(`services/identity/db/${name}.sql`);
 for(const f of ["save_role_profile","save_job_head_permissions"]){
  const body=sql.slice(sql.indexOf("FUNCTION medicuria_identity."+f+"("));
  assert.match(body.slice(0,body.indexOf("END $$;")),/holds_job\(p_cell,p_fac,p_admin,p_code\)[\s\S]*OWN_JOB_RIGHT_FORBIDDEN/,f);
 }
 assert.ok(read("services/identity/db/MANIFEST.sha256").includes(`${sha(sql)} identity owner ${name}.sql`));
 for(const f of ["services/identity/db/restore-order.txt","deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"]){
  const t=read(f);assert.ok(t.indexOf(name)>t.indexOf("job_roles_v1")&&t.indexOf("job_roles_v1")>0,f);
 }
});
test("the laboratory service says that it alerts at the entry; an alert is required at the validation for everyone",()=>{
 const file="V1386__m11_critical_alert_stated_by_the_service.sql",sql=read("services/clinical-core/db/migration/"+file);
 assert.equal(JSON.parse(read("registers/migration-sha256-lock.json")).files[file],sha(sql));
 assert.match(sql,/NEW\.status = 'VERIFIED' AND NEW\.interpretation IN/);
 assert.match(sql,/TG_OP = 'INSERT' AND NEW\.critical_alert_at_entry AND/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabResultService.java"),/INSERT INTO lab_results \([^)]*critical_alert_at_entry,analyzer_code,manual_qc_reason\) VALUES \([^)]*,true,\?,\?\)"/);
});
