// The reviewing hospital administrator's "Switch account" (owner, 22 December 2026), and the retired access administrator job.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {REVIEWER_PERSONAS,isReviewerToken} from "../apps/web/lib/app-shell/reviewer.mjs";
import {DRAWN_SIGN_IN_GROUPS,demoRole,withSecondPerson} from "../apps/web/lib/demo-login.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const token=claims=>"h."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".s";
test("only the reviewer's own session is marked, and a broken token never is",()=>{
 for(const key of REVIEWER_PERSONAS)assert.equal(isReviewerToken(token({medicuria_persona:key})),true);
 for(const other of [token({medicuria_persona:"jobnurse"}),token({}),"",undefined,"a.b.c"])assert.equal(isReviewerToken(other),false);
});
test("every account the switch list offers is one the server opens, the second person of each job included",()=>{
 const offered=withSecondPerson(DRAWN_SIGN_IN_GROUPS.flatMap(g=>g.roles));
 for(const role of offered)assert.ok(demoRole(role.id),role.id);
 for(const id of ["job-pharmacist","job-pharmacist-2","job-laboratoryscientist","job-laboratoryscientist-2","job-receptionist"])assert.ok(offered.some(r=>r.id===id),id);
});
test("the reviewer account is built on the installation and holds no name; the retired job is gone",()=>{
 assert.match(read("deploy/synthetic/init/job-accounts.sh"),/^account hospitalreviewer "Hospital administrator" orgeditor$/m);
 assert.match(read("deploy/synthetic/init/job-accounts.sh"),/^account hospitalreviewer2 "Hospital director" jobhospitaldirector$/m);
 for(const f of ["job-accounts","job-access","job-account-names"])assert.doesNotMatch(read("deploy/synthetic/init/"+f+".catalog"),/jobaccessadministrator/);
 assert.equal(demoRole("job-accessadministrator"),null);
});
