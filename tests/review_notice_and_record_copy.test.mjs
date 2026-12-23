// The message to the reviewers of an emergency access, and the patient's request for a copy of the record (23 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const SQL="services/identity/db/break_glass_review_notice_v1.sql";

test("the reviewers are told; never the person who used the access, and no reason or patient is written",()=>{
 const sql=read(SQL);
 assert.match(sql,/r\.can_review AND r\.active/);assert.match(sql,/r\.actor_id<>w\.actor_id/);
 const facts=sql.slice(sql.indexOf("jsonb_build_object('request',d.stage"),sql.indexOf("ON CONFLICT(event_id,recipient)"));
 assert.doesNotMatch(facts,/reason|patient/);
 assert.match(read("services/identity/db/MANIFEST.sha256"),new RegExp(createHash("sha256").update(sql).digest("hex")+" identity owner break_glass_review_notice_v1.sql"));
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/job_roles_added_rights_v1 break_glass_review_notice_v1; do/);
});

test("the message opens the review page of the workspace",async()=>{
 const {screenPath}=await import(pathToFileURL(fileURLToPath(new URL("apps/web/lib/app-shell/workforce-routes.mjs",root))));
 assert.ok(read("services/staff-signin/src/main/java/org/medicuria/signin/StaffNoticeSender.java").includes('"'+screenPath("M33-S07")+'"'));
});

test("the request for a copy goes to the privacy desk where that is set up, and stays a message elsewhere",()=>{
 const page=read("apps/web/components/patient-portal/PatientPortal.tsx");
 assert.match(page,/copy&&copyHere&&<DrawnForm[\s\S]{0,200}c\.act\("record-copies"/);assert.match(page,/copy&&!copyHere&&<S06/);
 assert.equal(read("apps/web/lib/patient-portal/patient-policy.ts").split("/^record-copies$/").length,3,"read and ask");
 for(const w of ["askCopySend:","askCopyNote:","copyWaiting:","copyOpened:"])assert.equal(read("apps/web/components/patient-portal/portal-text.ts").split(w).length,3,w+" in both languages");
 const java=read("services/portal-core/src/main/java/org/medicuria/portal/PrivacyReleaseConsent.java");
 assert.match(java,/"category","ACCESS"/);assert.match(java,/"Idempotency-Key",requestId\.toString\(\)/);
 assert.match(read("deploy/synthetic/init/round3-links.sh"),/m32:policy_evaluate,m32:case_create/);
});
