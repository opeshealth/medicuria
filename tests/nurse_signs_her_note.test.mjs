// A nurse signs the nursing note she wrote (launch test of 28 December 2026, NW1). The Nurse job could write a note and never sign it: the right was
// missing, so no screen could offer it. The right reaches new and installed hospitals alike; the note service still decides each signature (only the
// author signs her draft, and the hospital's review rule applies). Reads the files; needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const pilot=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>/^[a-z]+\|/.test(l)).map(l=>l.split("|"));
const holds=(persona,service)=>new Set(pilot.filter(r=>r[0]===persona&&r[1]===service).flatMap(r=>r[3].split(",")));
const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
const SIGN=["note.sign","note.single_sign"];

test("the ward nurse writes and signs her own note; she does not co-sign or flag another person's",()=>{
 for(const r of ["note.read","note.write",...SIGN])assert.ok(holds("wardnurse","clinical").has(r),r);
 for(const r of ["note.cosign","note.error.flag"])assert.ok(!holds("wardnurse","clinical").has(r),r);
 for(const j of ["jobnurse","jobnurse2"])for(const r of SIGN)assert.ok(phone[j].rights.includes(r),j+" "+r);
 for(const j of ["jobnurse","jobnurse2"])assert.deepEqual(phone[j].rights,[...phone[j].rights].sort(),j+" stays sorted");
});
test("a Nurse job an administrator edited receives the right once, and the undo takes back only that",()=>{
 const sql=read("services/identity/db/job_roles_added_rights_v5.sql"),undo=read("services/identity/undo/U_job_roles_added_rights_v5_2026-12-28.sql");
 const rows=t=>[...t.matchAll(/\('(JOB_[A-Z_]+)',ARRAY\[([^\]]*)\]\)/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(rows(sql),[["JOB_NURSE","'note.sign','note.single_sign'"]]);assert.deepEqual(rows(undo),rows(sql));
 assert.match(sql,/NOT EXISTS\(SELECT 1 FROM medicuria_identity\.role_profile_versions/);
 assert.match(undo,/v\.version<s\.version ORDER BY v\.version DESC LIMIT 1\) before/,"a right the job held just before stays");
 const hash=createHash("sha256").update(sql).digest("hex");assert.ok(read("services/identity/db/MANIFEST.sha256").includes(hash+" identity owner job_roles_added_rights_v5.sql"));
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/ job_roles_added_rights_v5 /,f);
 assert.match(read("services/identity/db/restore-order.txt"),/job_roles_added_rights_v4\.sql\njob_roles_added_rights_v5\.sql\n/);
 assert.ok(read("registers/release-files.txt").includes("services/identity/db/job_roles_added_rights_v5.sql\n"));
});
