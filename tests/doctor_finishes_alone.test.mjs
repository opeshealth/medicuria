// Owner decision, 22 December 2026: no step of a doctor's own work waits for a second person or a missing consent, unless the hospital switches it on.
// Static checks over the three layers (database, service, screen), the rights and the settings. Nothing here runs PostgreSQL or a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const MIG="services/clinical-core/db/migration/",V1219=read(MIG+"V1219__m05_doctor_finishes_alone.sql");
const catalogue=sql=>Object.fromEntries([...sql.slice(sql.indexOf("FUNCTION clinical_workflow_rule_catalogue()")).split("$c$")[1].matchAll(/^\s*\('([a-z._]+)', (true|false)\)/gm)].map(m=>[m[1],m[2]]));
const ALONE=["note.registration_before_signing","encounter.admission_second_person","encounter.transfer_second_person","encounter.outcome_second_person","emergency.outcome_second_person",
 "observation.verification_second_person","observation.alert_second_person","allergy.reconciliation_second_person","medication.reconciliation_second_person","medication.high_alert_second_check","imaging.report_second_reader"];

test("every rule is off by default, and the newest catalogue in the database equals the enum in the service",()=>{
 const own=catalogue(V1219);for(const k of ALONE)assert.equal(own[k],"false",k);
 assert.equal(own["prescription.unknown_inputs_doctor_may_proceed"],"true");assert.equal(own["admission.consent_required"],"false");
 const files=readdirSync(new URL("../"+MIG,import.meta.url)).filter(f=>/^V\d+__/.test(f)&&read(MIG+f).includes("FUNCTION clinical_workflow_rule_catalogue() RETURNS")).sort((a,b)=>Number(a.slice(1).split("__")[0])-Number(b.slice(1).split("__")[0]));
 // A file lists the whole catalogue ($c$), or, since V1500, copies the one in force and adds its own rules (UNION ALL VALUES): follow the files in order.
 let now={};
 for(const f of files){
  const sql=read(MIG+f);
  if(/clinical_workflow_rule_catalogue\(\) RETURNS[^\n]*\$c\$/.test(sql)){now=catalogue(sql);continue;}
  const added=/FROM rules_before_v\d+\s[\s\S]*?UNION ALL VALUES ([^;]*?)\) x;/.exec(sql)?.[1];assert.ok(added,f+" neither lists the catalogue nor adds to it");
  const rules=[...added.matchAll(/\('([a-z._]+)', (true|false), \d+\)/g)].map(m=>[m[1],m[2]]);assert.ok(rules.length,f+" adds no rule");
  now={...now,...Object.fromEntries(rules)};
 }
 const java=read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java");
 // Updated 2026-12-27: whether a patient's sex may be left out is no longer a choice (standard registration always records it). The database keeps the old
 // row, on, and the service reads it nowhere.
 assert.equal(now["registration.sex_required"],"true");delete now["registration.sex_required"];
 assert.doesNotMatch(java,/"registration\.sex_required"/);
 assert.deepEqual(now,Object.fromEntries([...java.matchAll(/^ [A-Z_]+\("([a-z._]+)",(true|false)\)/gm)].map(m=>[m[1],m[2]])));
});
test("an administrator finds a switch for every rule, in English and French",()=>{
 const settings=JSON.parse(read("registers/facility-settings.d/doctor-finishes-alone.json"));
 for(const k of ALONE){const s=settings.find(x=>x.key==="workflowRules."+k);assert.ok(s,k);assert.equal(s.default,false);assert.ok(s.labelEn&&s.labelFr&&s.helpEn&&s.helpFr);assert.equal(s.web.write.fixed.key,k);}
 for(const k of ["referral_second_person","referral_consent_required"])assert.equal(settings.find(x=>x.key===k)?.default,0,k);
});
test("the database stamps the rule on the row and checks it",()=>{
 for(const t of ["encounter_outcomes","observation_alerts","allergy_reconciliations","medication_reconciliations","imaging_report_versions"])
  assert.match(V1219,new RegExp("ADD CONSTRAINT "+t+"_second_person CHECK \\([^;]*second_person_required IS FALSE\\)"),t);
});
test("the doctor holds the right of each closing step, and not the rights that stay separate",()=>{
 const row=read("deploy/synthetic/init/pilot-roles.catalog").split(/\r?\n/).find(l=>l.startsWith("clinician|clinical|")).split("|")[3].split(",");
 for(const r of ["note.single_sign","note.error.flag","encounter.admission.approve","encounter.transfer.accept","bed:assign","adt:outcome:confirm","adt:outcome:confirm-death","medication:authorize","allergy:reconcile:check","medication:reconcile:check"])assert.ok(row.includes(r),r);
 for(const r of ["medication:witness","lab:verify","imaging:verify"])assert.ok(!row.includes(r),r);
});
test("a referral: second person and consent proof are settings, off by default, in the service and the database",()=>{
 const sql=read("services/referrals-core/db/migration/V567__m16_doctor_sends_own_referral.sql"),java=read("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralStore.java");
 assert.match(sql,/LIMIT 1\),false\)/);assert.match(sql,/referrals_consent_when_required CHECK\(consent_proof_id IS NOT NULL OR consent_required IS FALSE\)/);
 assert.match(sql,/authorized_by<>creator_id OR authorize_second_person IS FALSE/);assert.match(sql,/authorized_by<>sent_by OR send_second_person IS FALSE/);
 assert.match(java,/if\(ownOnly&&\(second\|\|!a\.id\(\)\.equals\(r\.get\("creator_id"\)\)\)\)throw new Problem\("permission_denied"\)/);
 assert.match(java,/Set\.of\("ACCEPTED","REJECTED"\)\.contains\(target\)&&a\.id\(\)\.equals\(r\.get\("creator_id"\)\)/,"nobody answers a referral they wrote");
});
test("asking for blood is not held for the consent by default; the tick is still sent",()=>{
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java"),/"blood_request_consent_required".*,0,0,1\)/);
 assert.equal(JSON.parse(read("registers/facility-settings.d/blood-bank-rules.json")).find(x=>x.key==="blood_request_consent_required").default,0);
 assert.match(read("apps/web/components/dashboards/doctor/drawn/TransfusionRequestForm.tsx"),/consentRecorded:consent/);
});
const ADT=read("apps/web/components/dashboards/doctor/drawn/DoctorAdtForms.tsx");
test("another patient on the form: nothing written about the previous one stays",()=>{
 assert.match(ADT,/const pickPatient=\(v:string\)=>\{if\(v!==patient\)clear\(\);/);assert.match(ADT,/if\(encounter&&v!==encounter\)clear\(\);/);
 // Every form of the file hands over a clear that resets each of its own fields.
 const forms=ADT.split(/export function /).slice(1).filter(f=>f.includes("useEncounterForms(lang"));assert.equal(forms.length,4);
 for(const f of forms){
  const clear=/useEncounterForms\(lang,\(\)=>\{(.*?)\}(?:,start)?\)/.exec(f)?.[1]??"",name=f.slice(0,f.indexOf("("));
  for(const m of f.matchAll(/\[\w+,(set\w+)\]=useState/g))if(m[1]!=="setPlace")assert.ok(clear.includes(m[1]+"("),name+" keeps "+m[1]);
 }
 const tx=read("apps/web/components/dashboards/doctor/drawn/TransfusionRequestForm.tsx"),pick=/const pickPatient=[\s\S]*?\n \};/.exec(tx)[0];
 for(const s of ["setProduct","setUnits","setUrgency","setHb","setWhy","setConsent(false)","setMsg"])assert.ok(pick.includes(s),s);
 assert.match(tx,/onChange=\{e=>pickPatient\(e\.target\.value\)\}/);
 assert.match(ADT,/if\(now\.current!==asked\)return true;/,"a late answer for the previous patient is not shown");
});
test("the admission form saves without the consent tick, and a signed discharge is confirmed at once",()=>{
 assert.doesNotMatch(ADT,/if\(!consent\)|needConsent|different person|autre personne que/);assert.match(ADT,/consent\?t\.consented:""/);
 const hand=read("apps/web/components/dashboards/doctor/drawn/ward-handoffs.ts");
 assert.match(hand,/"outcome-confirm\/"\+outcome/);assert.match(hand,/maker_checker_required/);
 for(const f of [ADT,read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx")])assert.match(f,/await confirmStayOutcome\(/);
});
