// Who writes and approves the prescribing rule package is a hospital setting (owner decision, 22 December 2026). Default: three jobs share it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isAllowed} from "../apps/web/lib/content/proxy-policy.ts";
import {dictionaries} from "../apps/web/lib/content/i18n.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const J="services/clinical-content-core/src/main/java/org/medicuria/content/";
const grants=who=>read("deploy/synthetic/init/pilot-roles.catalog").split(/\r?\n/).filter(l=>l.startsWith(who+"|content|")).flatMap(l=>l.split("|")[3].split(","));
const SHARED=["m30:package_author_shared","m30:package_validate_shared","m30:review_policy_shared"];

test("the setting is registered once, with three jobs as the default, for the right that writes these settings",()=>{
 const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")).filter(s=>s.key==="m30.rulePackageApproval");
 assert.equal(all.length,1);assert.equal(all[0].default,"THREE_JOBS");assert.deepEqual(all[0].options,["THREE_JOBS","MEDICAL_DIRECTORS"]);
 assert.equal(all[0].permission,"m30:governance_settings");assert.equal(all[0].labelFr.length>0,true);
});
test("the jobs hold only their own shared rights and nobody in the pharmacy may change the setting",()=>{
 assert.deepEqual(grants("pharmacist").filter(p=>/package|review/.test(p)),["m30:package_read","m30:package_author_shared","m30:package_validate_shared"]);
 assert.deepEqual(grants("medconfigchecker"),["m30:package_read","m30:review_policy_shared"]);
 for(const who of ["pharmacist","pharmacychecker","pharmtech","medconfigmaker","medconfigchecker"])
  for(const p of ["m30:governance_settings","m30:competency_verify","m30:package_author","m30:package_validate","m30:review_policy","m30:review_clinical","m30:activation_manage"])assert.ok(!grants(who).includes(p),who+" "+p);
 for(const who of ["pharmacist","pharmacychecker","pharmtech","medconfigmaker"])assert.ok(!grants(who).includes("m30:review_policy_shared"),who);
});
test("the administrators save the setting from Hospital settings; their right opens nothing else",()=>{
 for(const who of ["hospitaldirector","orgeditor","itadmin"]){assert.ok(grants(who).includes("m30:governance_settings"),who);
  // The hospital director confirms a competency (drawing 15); that is a right of its own.
  assert.equal(grants(who).includes("m30:competency_verify"),who==="hospitaldirector",who+" m30:competency_verify");
  for(const p of ["m30:governance_decide","m30:review_policy_shared","m30:package_author_shared"])assert.ok(!grants(who).includes(p),who+" "+p);
  // The hospital director reads every register, the rule packages too (owner, 24 December 2026); the other two do not.
  assert.equal(grants(who).includes("m30:package_read"),who==="hospitaldirector",who+" m30:package_read");}
 for(const who of ["contentauthor","contentclinicalreviewer","contentpolicyreviewer"])assert.ok(!grants(who).includes("m30:governance_settings"),who);
 const service=read(J+"GovernanceService.java");
 assert.equal(service.split("Perm.GOV_SETTINGS").length-1,3,"the read, the save and the offer of the save (mayChangeSettings) only");
 // The medical director confirms a competence only at a hospital where the hospital director decides: a director cannot confirm their own (V563).
 assert.match(service,/confirmCompetency\(Actor a[^{]*\{[^}]*if\(!a\.grants\(\)\.contains\(Perm\.GOV_DECIDE\)\)a\.require\(Perm\.COMPETENCY_VERIFY\)/);
 assert.match(service,/!a\.grants\(\)\.contains\(Perm\.COMPETENCY_VERIFY\)&&MEDICAL_DIRECTOR\.equals\(limits\(\)\.decider\(\)\)\)throw new Violation\("permission_denied"\)/);
 const m30=JSON.stringify(JSON.parse(read("apps/web/lib/app-shell/catalog.json"))).match(/"permissionPrefixes":\["m30:package"[^\]]*\]/)[0];
 assert.ok(!JSON.parse(m30.slice(21)).some(p=>"m30:governance_settings".startsWith(p)),"the right does not open the clinical content module");
 assert.match(read("apps/web/components/facility-configuration/SettingsArea.tsx"),/active==="clinical"&&<GovernanceSettingsForm/);
 const form=read("apps/web/components/facility-configuration/GovernanceSettingsForm.tsx");assert.match(form,/expectedRevision:read\.revision/);assert.match(form,/stale_version/);
 // The director opens the same control panel as the administrators (26 December 2026): its section "clinical" has the form.
 assert.match(read("apps/web/components/analytics/director/shared.tsx"),/CONTROL_PANEL=screenPath\("M29-S01"\)/);
});
test("the database keeps the guards of the first migration and refuses a shared approval in the other mode",()=>{
 const sql=read("services/clinical-content-core/db/migration/V562__m30_rule_package_approval_setting.sql");
 assert.match(sql,/DEFAULT 'THREE_JOBS'/);assert.match(sql,/right_used='SHARED' AND role='POLICY'/);assert.match(sql,/m30_shared_right_off/);
 assert.doesNotMatch(sql,/protect_package|protect_approval|DROP |DISABLE|INSERT INTO|UPDATE medicuria/);
});
test("the service checks the setting for every shared step and keeps the independence rules",()=>{
 const p=read(J+"PackageService.java");
 for(const [full,shared] of [["PKG_AUTHOR","PKG_AUTHOR_SHARED"],["PKG_VALIDATE","PKG_VALIDATE_SHARED"],["REVIEW_POLICY","REVIEW_POLICY_SHARED"]])assert.ok(p.includes(`rightFor(a,Perm.${full},Perm.${shared})`),shared);
 assert.match(p,/if\("CLINICAL"\.equals\(role\)\)a\.require\(Perm\.REVIEW_CLINICAL\);/);assert.match(p,/reviewer_must_be_independent/);
 assert.match(read(J+"domain/Domain.java"),/CLINICAL_ONLY=[^;]*REVIEW_POLICY_SHARED/);
 assert.match(read(J+"GovernanceService.java"),/putSettings\(Actor a[^{]*\{\s*if\(!a\.grants\(\)\.contains\(Perm\.COMPETENCY_VERIFY\)\)a\.require\(Perm\.GOV_SETTINGS\)/);
 for(const s of SHARED)assert.ok(read("contracts/openapi/medicuria-m30-content-v1.yaml").includes(s),s);
});
test("the pages offer the steps the service accepts, in both languages, and the page is reached without a menu line",()=>{
 assert.ok(isAllowed("GET","packages/approval-rule"));assert.ok(!isAllowed("POST","packages/approval-rule"));
 const packages=read("apps/web/components/content/Packages.tsx"),approvals=read("apps/web/components/content/Approvals.tsx");
 for(const s of ["mayWrite","mayValidate"])assert.ok(packages.includes(`may("${s}")`),s);
 for(const s of ["mayWrite","mayReviewClinical","mayReviewPolicy","mayRevoke","mayRetire","mayReadGovernance"])assert.ok(approvals.includes(`"${s}"`),s);
 for(const k of ["pk.who.THREE_JOBS","pk.who.MEDICAL_DIRECTORS","gv.rulePackage","err.rule_package_medical_directors_only"])assert.ok(dictionaries.en[k]&&dictionaries.fr[k]&&dictionaries.en[k]!==dictionaries.fr[k],k);
 assert.match(read("apps/web/components/content/Governance.tsx"),/rulePackageApproval:who/);
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");assert.match(page,/if\(drawnRole==="R11"&&\(screenId==="M30-S03"\|\|screenId==="M30-S04"\)\)\{\s*const m30=/);
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")).drawn["JOB-PHARMACIST"];assert.doesNotMatch(JSON.stringify(nav),/M30-S03|M30-S04/);
 const first=read("apps/web/components/facility-configuration/FirstDaySetup.tsx");assert.match(first,/packages\/approval-rule/);assert.match(first,/rulesWho\[rule\.who\]/);
});
