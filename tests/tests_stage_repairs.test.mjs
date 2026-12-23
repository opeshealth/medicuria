// Tests stage (laboratory, imaging, blood bank), 23 December 2026: what must stay true after the repairs. Static: no server and no database.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8").replaceAll("\r\n","\n");
const register=f=>JSON.parse(read("registers/facility-settings.d/"+f));
const OPS="services/operations-core/",BLOOD=OPS+"src/main/java/org/medicuria/operations/blood/";

test("a critical laboratory value alerts at entry and says it is not validated",()=>{
 const relay=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabNotificationRelay.java");
 assert.match(relay,/"Critical laboratory result, not yet validated"/);
});
test("one person validating alone is off by default, in the laboratory and in the blood bank",()=>{
 const lab=register("lab-results-safety.json");
 assert.equal(lab.find(s=>s.key==="lab.ownResultValidationAllowed").default,0);
 assert.equal(lab.find(s=>s.key==="lab.criticalEscalationMinutes").default,30);
 assert.equal(register("blood-bank-emergency.json").find(s=>s.key==="blood_lab_one_person_allowed").default,0);
 assert.match(read(OPS+"src/main/java/org/medicuria/operations/FacilitySettings.java"),/"blood_lab_one_person_allowed".*,0,0,1\)/);
 assert.match(read("apps/web/components/drawn-support/register/RegisterPages.tsx"),/alone:"blood_lab_one_person_allowed"/);
 // The database reads the same setting.
 assert.match(read(OPS+"db/migration/V1334__m15_emergency_release_and_one_person_laboratory.sql"),/setting_key='blood_lab_one_person_allowed' AND s\.value=to_jsonb\(1\)/);
});
test("an emergency release needs a doctor's reason, uses only units the hospital names, and keeps the bedside checks",()=>{
 const store=read(BLOOD+"BloodStore.java"),requests=read(BLOOD+"BloodRequestStore.java");
 assert.match(requests,/a\.require\("m15:request"\);a\.require\("m15:reaction_review"\);/);
 assert.match(requests,/emergency_reason_required/);
 for(const c of ["emergency_units_not_configured","emergency_unit_not_allowed","emergency_release_used","bedside_checks_incomplete","bedside_checker_must_be_independent"])assert.ok(store.includes(c),c);
 // No product or blood group is written by us: the migration inserts no rule.
 assert.doesNotMatch(read(OPS+"db/migration/V1334__m15_emergency_release_and_one_person_laboratory.sql"),/INSERT INTO medicuria_operations\.blood_compat_policy/);
});
test("the doctor signs on the request form, only for an emergency, and every refusal has words in both languages",async()=>{
 const form=read("apps/web/components/dashboards/doctor/drawn/TransfusionRequestForm.tsx");
 assert.match(form,/const signed=urgency==="EMERGENCY"&&now;/);assert.match(form,/emergencyReason:nowWhy\.trim\(\)/);
 const {serverMessage}=await import("../apps/web/lib/clinical/server-message.ts");
 for(const c of ["emergency_reason_required","emergency_units_not_configured","emergency_unit_not_allowed","emergency_release_used","emergency_release_already_signed","emergency_release_already_reviewed","second_check_not_needed"]){
  assert.notEqual(serverMessage(c,"en"),serverMessage(c,"fr"),c);assert.ok(!serverMessage(c,"en").includes(c),c);
 }
});
test("a request already sent can be signed from the transfusion form and the order panel, and a missing hospital rule is said before signing",()=>{
 const form=read("apps/web/components/dashboards/doctor/drawn/TransfusionRequestForm.tsx"),panel=read("apps/web/components/dashboards/doctor/drawn/OrderPanel.tsx");
 assert.match(form,/"POST","request-emergency-release\/"\+requestId/);
 assert.match(form,/x\.urgency==="EMERGENCY"&&!x\.emergencySignedAt&&<EmergencySignature/);
 assert.match(panel,/order\.toSign&&<EmergencySignature/);
 assert.match(form,/emergencyRules===0/);assert.match(form,/The blood bank enters them \(Blood bank rules/);assert.match(form,/La banque de sang les saisit/);
 assert.match(read(BLOOD+"BloodStore.java"),/count\("blood_compat_policy",EMERGENCY_LIVE,a\)\)\);/);
});
test("the blood bank is told of urgent requests and the doctor of a refusal",()=>{
 const requests=read(BLOOD+"BloodRequestStore.java");
 assert.match(requests,/tellBank\(a,r\.commandId\(\)/);assert.match(requests,/if\("REFUSED"\.equals\(to\)\)tell\(a,d\.commandId\(\),List\.of\(r\.requestedBy\(\)\)/);
});
