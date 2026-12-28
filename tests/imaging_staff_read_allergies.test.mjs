// The radiographer and the radiologist read the allergies of the patient of an examination (launch test of 28 December 2026, I2). Both give contrast, and
// the imaging pages said "Your role cannot read allergies". The right reaches new and installed hospitals alike; they read only, and the allergy
// service still decides each reading. Reads the files; needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const pilot=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>/^[a-z]+\|/.test(l)).map(l=>l.split("|"));
const holds=(persona,service)=>new Set(pilot.filter(r=>r[0]===persona&&r[1]===service).flatMap(r=>r[3].split(",")));
const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
const JOBS=["jobradiographer","jobradiographer2","jobradiologist","jobradiologist2"];

test("the radiographer and the radiologist read allergies; they do not record, assess or correct them",()=>{
 for(const p of ["imagingtech","imagingreporter"]){
  assert.ok(holds(p,"clinical").has("allergy:read"),p);
  for(const r of ["allergy:record","allergy:assess","allergy:correct","allergy:reconcile"])assert.ok(!holds(p,"clinical").has(r),p+" "+r);
 }
 for(const j of JOBS){
  assert.ok(phone[j].rights.includes("allergy:read"),j);
  assert.ok(!phone[j].rights.includes("allergy:record"),j);
  assert.deepEqual(phone[j].rights,[...phone[j].rights].sort(),j+" stays sorted");
 }
});
test("an imaging job an administrator edited receives the right once, and the undo takes back only that",()=>{
 const sql=read("services/identity/db/job_roles_added_rights_v6.sql"),undo=read("services/identity/undo/U_job_roles_added_rights_v6_2026-12-28.sql");
 const rows=t=>[...t.matchAll(/\('(JOB_[A-Z_]+)',ARRAY\[([^\]]*)\]\)/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(rows(sql),[["JOB_RADIOGRAPHER","'allergy:read'"],["JOB_RADIOLOGIST","'allergy:read'"]]);assert.deepEqual(rows(undo),rows(sql));
 assert.match(sql,/NOT EXISTS\(SELECT 1 FROM medicuria_identity\.role_profile_versions/);
 assert.match(undo,/v\.version<s\.version ORDER BY v\.version DESC LIMIT 1\) before/,"a right the job held just before stays");
 const hash=createHash("sha256").update(sql).digest("hex");assert.ok(read("services/identity/db/MANIFEST.sha256").includes(hash+" identity owner job_roles_added_rights_v6.sql"));
 // After version 4, wherever version 5 stands: the two do not depend on each other.
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/ job_roles_added_rights_v4 (job_roles_added_rights_v5 )?job_roles_added_rights_v6 /,f);
 const order=read("services/identity/db/restore-order.txt").split("\n");
 assert.ok(order.indexOf("job_roles_added_rights_v6.sql")>order.indexOf("job_roles_added_rights_v4.sql"));
 assert.ok(read("registers/release-files.txt").includes("services/identity/db/job_roles_added_rights_v6.sql\n"));
});
