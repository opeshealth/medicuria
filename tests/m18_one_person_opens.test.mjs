// One records officer may open a portal account (m18.onePersonOpensAccount): the identity check stays, the database decides, the page needs one press.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isAllowed,safeSegments} from "../apps/web/lib/patient-portal/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");

test("the setting is on as shipped, and nothing opens without the identity check",()=>{
 const s=JSON.parse(read("registers/facility-settings.d/portal-admin.json")).find(x=>x.key==="m18.onePersonOpensAccount");
 assert.equal(s.default,true);
 const java=read("services/portal-core/src/main/java/org/medicuria/portal/PortalStore.java"),rules=read("services/portal-core/src/main/java/org/medicuria/portal/Rules.java");
 assert.equal(java.match(/boolean alone=onePerson\(actor\);\n   if\(!alone&&/g)?.length,2,"both steps ask the setting");
 assert.match(rules,/"INVITED",Set\.of\("VERIFIED","CLOSED"\)/,"never from invited straight to open");
});
test("the database stamps the hospital's choice and keeps the check",()=>{
 const sql=read("services/portal-core/db/migration/V1572__m18_one_person_opens_an_account.sql");
 assert.match(sql,/COALESCE\(decided,NEW\.verify_alone_allowed,false\)/);
 assert.match(sql,/COALESCE\(decided,NEW\.open_alone_allowed,false\)/);
 assert.match(sql,/verified_by<>inviter_id OR verify_alone_allowed IS TRUE/);
 assert.match(sql,/activated_by<>verified_by OR open_alone_allowed IS TRUE/);
 assert.doesNotMatch(sql,/proxy_grants|result_releases|DISABLE TRIGGER/,"family access and releases keep their second person");
});
test("the desk checks and opens in one press, and a repeat goes on where it stopped",()=>{
 assert.ok(safeSegments(["accounts","opening-rule"])&&isAllowed("GET","accounts/opening-rule")&&!isAllowed("POST","accounts/opening-rule"));
 const ui=read("apps/web/components/patient-portal/PortalStaffDesk.tsx");
 assert.match(ui,/if\(reference\.length<3\)\{setInviteError\(t\.needRef\);return;\}/);
 const both=ui.slice(ui.indexOf("const checkAndOpen="),ui.indexOf("const inviteAndOpen="));
 assert.ok(both.indexOf("/verify")>0&&both.indexOf("/activate")>both.indexOf("/verify"));
 assert.match(both,/if\(ok\)\{checkIntent\.done\(\);openIntent\.done\(\);\}/,"keys are kept until the account is open");
 assert.equal(ui.match(/accountsNoteOne:"/g)?.length,2,"English and French");
});
