// job_roles_added_rights_v7.sql: a pharmacy job an administrator edited receives the right to open a counter sale once.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const V7="job_roles_added_rights_v7",PHARMACY=[["JOB_PHARMACIST","'m19:counter_sale'"],["JOB_PHARMACY_TECHNICIAN","'m19:counter_sale'"]];

test("an edited pharmacy job receives the right once, and the undo takes back only that",()=>{
 const sql=read(`services/identity/db/${V7}.sql`),undo=read(`services/identity/undo/U_${V7}_2027-01-02.sql`);
 const rows=t=>[...t.matchAll(/\('(JOB_[A-Z_]+)',ARRAY\[([^\]]*)\]\)/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(rows(sql),PHARMACY);assert.deepEqual(rows(undo),PHARMACY);
 // Below the list of jobs the rule is the one of version 6, word for word.
 const rule=t=>t.slice(t.indexOf("   FOR UPDATE OF r LOOP"));
 assert.ok(rule(sql).length>300);assert.equal(rule(sql),rule(read("services/identity/db/job_roles_added_rights_v6.sql")));
});
test("every way of installing applies it after version 6",()=>{
 const hash=createHash("sha256").update(read(`services/identity/db/${V7}.sql`)).digest("hex");
 assert.ok(read("services/identity/db/MANIFEST.sha256").includes(`${hash} identity owner ${V7}.sql\n`));
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/ job_roles_added_rights_v6 job_roles_added_rights_v7 /,f);
 assert.match(read("services/identity/db/restore-order.txt"),/\njob_roles_added_rights_v6\.sql\njob_roles_added_rights_v7\.sql\n/);
 assert.ok(read("registers/release-files.txt").includes(`services/identity/db/${V7}.sql\n`));
});
test("a release runs the whole list on an installation that exists",()=>{
 const deploy=read("deploy/release/deploy.sh"),init=read("deploy/synthetic/init/identity-init.sh");
 assert.match(deploy,/run --rm --no-deps -T -e MEDICURIA_IDENTITY_LATE=0 identity-init/);assert.match(deploy,/\nidentity_step\n/);
 for(const f of ["staff_current_jobs_v1","director_stand_in_v1",V7])assert.match(init,new RegExp(" "+f+"[ ;]"),f);
 assert.ok(init.indexOf(" staff_current_jobs_v1 ")<init.indexOf(" director_stand_in_v1"),"the stand-in's version of staff_current_jobs is the one that stays");
});
test("the phone knows the right for the same jobs",()=>{
 const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
 for(const k of ["jobpharmacist","jobpharmacist2","jobpharmacytechnician","jobpharmacytechnician2"]){
  assert.ok(phone[k].rights.includes("m19:counter_sale"),k);assert.deepEqual(phone[k].rights,[...phone[k].rights].sort(),k);}
});
test("version 8: every job that reads the statistics counts the staff in post, and nobody else does",()=>{
 const V8="job_roles_added_rights_v8",sql=read(`services/identity/db/${V8}.sql`),undo=read(`services/identity/undo/U_${V8}_2027-01-02.sql`);
 const jobs=t=>[...t.matchAll(/\('(JOB_[A-Z_]+)',ARRAY\['m24:statistics_read'\]\)/g)].map(m=>m[1]).sort();
 assert.deepEqual(jobs(sql),["JOB_DOCTOR","JOB_HOSPITAL_DIRECTOR","JOB_MEDICAL_DIRECTOR","JOB_SPECIALIST_DOCTOR","JOB_STATISTICIAN"]);assert.deepEqual(jobs(undo),jobs(sql));
 const rule=t=>t.slice(t.indexOf("   FOR UPDATE OF r LOOP"));assert.equal(rule(sql),rule(read(`services/identity/db/${V7}.sql`)));
 assert.ok(read("services/identity/db/MANIFEST.sha256").includes(`${createHash("sha256").update(sql).digest("hex")} identity owner ${V8}.sql\n`));
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/ job_roles_added_rights_v7 job_roles_added_rights_v8 /,f);
 assert.match(read("services/identity/db/restore-order.txt"),/\njob_roles_added_rights_v7\.sql\njob_roles_added_rights_v8\.sql\n/);
 assert.ok(read("registers/release-files.txt").includes(`services/identity/db/${V8}.sql\n`));
 const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
 for(const [k,j] of Object.entries(phone))assert.equal(j.rights.includes("m24:statistics_read"),j.rights.includes("statistics:read"),k);
});
