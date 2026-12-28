// The doctor confirms with one tick; the program never confirms for the doctor (audit findings HAZ-02, HAZ-04, FHIR-01).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {allergyChoice,allergyQuestion} from "../apps/web/lib/medication/allergy-choice.mjs";
import {INTERACTION_ACK,notSentText,sendToPharmacy} from "../apps/web/lib/medication/send-to-pharmacy.mjs";
const read=f=>readFileSync(f,"utf8"),D="d".repeat(64);
const check=x=>({allergies:[],confirmationRequired:true,allergyListDigest:D,allergyStatus:"NOT_ASSESSED",statusMustBeRecorded:false,...x});

test("a patient whose allergies were never assessed needs one tick, and an assessed one needs none",()=>{
 for(const allergyStatus of ["NOT_ASSESSED","UNKNOWN"]){
  assert.equal(allergyQuestion(check({allergyStatus})),"unassessed");
  assert.deepEqual(allergyChoice(check({allergyStatus}),false),{ready:false});
  assert.deepEqual(allergyChoice(check({allergyStatus}),true),{digest:D,ready:true});
 }
 const none=check({allergyStatus:"NO_KNOWN_ALLERGIES",confirmationRequired:false});
 assert.equal(allergyQuestion(none),"none");assert.deepEqual(allergyChoice(none,false),{ready:true});
 assert.equal(allergyQuestion(check({allergies:[{}]})),"list");assert.deepEqual(allergyChoice(check({allergies:[{}]}),false),{ready:false});
 assert.deepEqual(allergyChoice(null,true),{ready:false},"unread allergies never allow signing");
});
test("with the setting off nothing is asked; a status the safety rules need is never ticked away",()=>{
 assert.deepEqual(allergyChoice(check({confirmationRequired:false}),false),{ready:true});
 for(const confirmationRequired of [true,false])for(const ticked of [true,false])
  assert.deepEqual(allergyChoice(check({confirmationRequired,statusMustBeRecorded:true}),ticked),{ready:false});
});
test("the panel names the tick in English and French and saves the answer in the patient's record",()=>{
 const ui=read("apps/web/components/medication/AllergyReading.tsx");
 assert.match(ui,/I asked the patient or family: no known allergies/);assert.match(ui,/J’ai interrogé le patient ou la famille : aucune allergie connue/);
 assert.match(ui,/"assess\/"\+/);assert.match(ui,/kind:"NO_KNOWN_ALLERGIES"/);
});

const ok=data=>({ok:true,status:200,data});
const server=()=>{const calls=[];return{calls,call:async(m,route,body)=>{calls.push({route,body});return route.startsWith("detail/")?ok({status:"DRAFT",version:1,currentRevision:7}):route.startsWith("interactionScreen/")?ok({acknowledgementRequired:true}):ok({});}};};
test("the interaction acknowledgement leaves only when the doctor ticked it",async()=>{
 for(const ticked of [undefined,false]){
  const s=server();assert.deepEqual(await sendToPharmacy(s.call,"o","c",D,ticked),{sent:false,reason:"interaction_not_acknowledged"});
  assert.ok(!s.calls.some(c=>c.route.startsWith("authorize/")));
 }
 const s=server();assert.deepEqual(await sendToPharmacy(s.call,"o","c",D,true),{sent:true});
 assert.equal(s.calls.at(-1).body.interactionAcknowledgement,INTERACTION_ACK);
 assert.match(notSentText("interaction_not_acknowledged",false),/[Tt]ick/);assert.match(notSentText("interaction_not_acknowledged",true),/[Cc]ochez/);
});
test("the prescription drawer shows the tick and sends the same draft again after it",()=>{
 const ui=read("apps/web/components/consultation/ConsultationDrawers.tsx");
 assert.match(ui,/id="cvw-rx-ix"/);assert.match(ui,/allergyRead\.digest,ixTicked,/);assert.match(ui,/unsent\.current/);
 assert.doesNotMatch(ui,/sending confirms you checked|l’envoi confirme/);
});
const {unknownInputs,unknownTick,reasonNeeded}=await import("../apps/web/lib/medication/unknown-inputs.mjs");
const refusing=(error,assessed)=>{const calls=[];let accepted=null;return{calls,call:async(m,route,body)=>{calls.push({route,body});
 if(route.startsWith("detail/"))return ok({status:"DRAFT",version:1,currentRevision:7});if(route.startsWith("interactionScreen/"))return ok({});
 if(route.startsWith("assess/"))return ok(assessed);accepted=body.acceptedUnknownInputs;return accepted?ok({}):{ok:false,status:409,error};}};};
test("missing safety information is named, and the same doctor goes on with one tick",async()=>{
 const unknown=["m06.weight","rule:RENAL_DOSE"],s=refusing("safety_inputs_incomplete",{unknownInputs:unknown,doctorMayProceed:true}),newId=()=>"a1";
 assert.deepEqual(await sendToPharmacy(s.call,"o","c",D,true,{newId}),{sent:false,reason:"inputs_unknown",unknown});
 assert.ok(!s.calls.some(c=>c.body?.acceptedUnknownInputs),"never accepted on the doctor's behalf");
 assert.deepEqual(await sendToPharmacy(s.call,"o","c",D,true,{newId,acceptedUnknown:unknown}),{sent:true});
 assert.deepEqual(s.calls.at(-1).body.acceptedUnknownInputs,unknown);
 const off=refusing("safety_inputs_incomplete",{unknownInputs:unknown,doctorMayProceed:false});
 assert.equal((await sendToPharmacy(off.call,"o","c",D,true,{newId})).reason,"safety_inputs_incomplete","the hospital switched it off");
 assert.equal(unknownTick(unknown,false),"Cannot be known now: weight, check not possible: renal dose. I prescribe knowing this.");
 assert.match(unknownTick(["m07.allergy_status"],true),/^Ne peut pas être connu maintenant : allergies\. Je prescris en le sachant\.$/);
});
test("a known finding still needs its own reason",()=>{
 const miss={outcome:"INPUTS_INCOMPLETE",inputVersions:[{inputId:"x.y",missing:true,stale:false}],findings:[]},vague={outcome:"REVIEW_REQUIRED",findings:[{code:"W",severity:"INDETERMINATE"}]};
 assert.deepEqual(unknownInputs(miss),["x.y"]);assert.equal(reasonNeeded(miss),false);
 assert.deepEqual(unknownInputs(vague),["rule:W"]);assert.equal(reasonNeeded(vague),false);
 assert.equal(reasonNeeded({outcome:"REVIEW_REQUIRED",findings:[...vague.findings,{code:"ALLERGY",severity:"WARNING"}]}),true);
 assert.equal(reasonNeeded({outcome:"REVIEW_REQUIRED",findings:[]}),true);
});
test("the phone confirms nothing by itself",()=>{
 const api=read("apps/workforce-mobile/src/consult/orders.ts"),ui=read("apps/workforce-mobile/src/consult/OrderPanels.tsx");
 assert.match(api,/acknowledgementRequired && !ticks\.interactionsChecked\) return/);assert.match(api,/ticks\.allergiesReadDigest \?/);
 assert.match(ui,/readTicked && check\?\.allergyListDigest/);assert.match(ui,/interactionsChecked: ixTicked/);assert.match(ui,/unknownTicked \? \{ acceptedUnknown: unknown \}/);
});
test("the rule for missing information is in the enum, the settings and every catalogue from V1217 on",()=>{
 const key="prescription.unknown_inputs_doctor_may_proceed";
 assert.ok(read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java").includes(`"${key}",true`));
 assert.ok(read("registers/facility-settings.d/prescription-allergies-read.json").includes(`workflowRules.${key}`));
 const dir="services/clinical-core/db/migration/";
 for(const f of readdirSync(dir)){const n=Number(/^V(\d+)__/.exec(f)?.[1]);
  const sql=n>=1217?read(dir+f):"";
  // A file may also write the catalogue from a copy of what stands (V1500). It then names no old rule, but must itself stop when any rule would be dropped or changed.
  const copied=/CREATE TEMPORARY TABLE (\w+) ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue\(\);/.exec(sql)?.[1];
  const built=sql.includes("EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue()"); // written from the copy, not listed by hand
  if(copied&&built){assert.ok(new RegExp("IF EXISTS \\(SELECT rule_key, default_on FROM "+copied+" EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue\\(\\)\\) THEN\\s+RAISE EXCEPTION").test(sql),f+" copies the catalogue without checking that no rule is lost");continue;}
  if(sql.includes("FUNCTION clinical_workflow_rule_catalogue()"))for(const k of [`('${key}', true)`,"('admission.consent_required', false)"])assert.ok(sql.includes(k),f+" lacks "+k);}
});
test("signing, a stop, a reconciliation and an allergy change assess the other prescriptions again; the pharmacist reads why one waits",()=>{
 const j="services/clinical-core/src/main/java/org/medicuria/",m=read(j+"medication/MedicationJdbc.java");
 assert.equal((m.match(/^  recheckOthers\(a,command,/gm)??[]).length,3);
 assert.equal((read(j+"allergy/AllergyHttpHandler.java").match(/^      changed\(a,/gm)??[]).length,4);
 assert.equal((read(j+"doseadministration/DoseAdministrationHttpHandler.java").match(/^      changed\(a,/gm)??[]).length,3,"a dose, a dose not given, a correction");
 for(const root of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"])
  assert.equal((read(j+root).match(/recheckOthers\(a,command,patient,null,now\)/g)??[]).length,3,root+": after an allergy, after a dose and after two records become one or are separated");
 // 27 December 2026: the nurse waited more than nine seconds for this and read that the refused dose was perhaps not saved. The answer waits two seconds at most.
 assert.match(m,/start\(\(\)->recheckNow\(a,command,ofPatient,except,now\)\);\s+try\{work\.join\(RECHECK_ANSWER_WAIT\);\}/);assert.match(m,/RECHECK_ANSWER_WAIT=java\.time\.Duration\.ofSeconds\(2\)/);
 // The service's own step: the person needs no right to assess, and the record says that nobody asked.
 assert.match(m,/if\(!automatic\)need\(a,"medication:assess"\)/);assert.match(m,/"medication\.reassess\.automatic"/);
 // A ticket survives only a clearance at the present revision, with the pharmacist's interaction review still complete; the database checks it too.
 const rel=read(j+"medication/MedicationRelease.java");
 assert.match(rel,/orderReviewRequired\(h\.assessedPost\(\),revision\)\)return false;/);assert.match(rel,/clearedSince\(c,a,t,h,revision\)\)cleared=revision;else denial="safety_revision_changed"/);
 assert.match(read("services/clinical-core/db/migration/V1230__m08_automatic_recheck_and_cleared_release.sql"),/o\.assessed_post_revision >= NEW\.cleared_revision/);
 assert.match(read("apps/web/lib/clinical/server-message.ts"),/ order_review_required:p\("The doctor must reassess[^"]+","Le médecin doit[^"]+"\)/);
 assert.match(read("apps/workforce-mobile/src/pharmacy/text.ts"),/ order_review_required: \['The doctor must/);
 assert.match(read("apps/web/components/pharmacy/drawn/dispense.tsx"),/Age and sex could not be read","L’âge et le sexe/);
});
test("the short diagnosis list is named for what it is and another diagnosis can be typed",()=>{
 const ui=read("apps/web/components/consultation/ConsultationDrawers.tsx");
 assert.doesNotMatch(ui,/Search ICD-10|Rechercher un diagnostic CIM-10/);
 assert.match(ui,/Common diagnoses/);assert.match(ui,/Diagnostics courants/);
 assert.match(ui,/value=\{dxCode\} onChange/);assert.match(ui,/value=\{dxDisplay\} onChange/);
});
test("the database and the service ask the same allergy question",()=>{
 const sql=read("services/clinical-core/db/migration/V1217__m08_allergies_never_assessed.sql"),java=read("services/clinical-core/src/main/java/org/medicuria/medication/MedicationAllergyReading.java");
 assert.match(sql,/CREATE FUNCTION medication_allergy_status\(/);assert.match(java,/SELECT medication_allergy_status\(\?,\?\)/);
 assert.match(sql,/NEW\.allergy_status := medication_allergy_status\(/);
 assert.match(sql,/NEW\.confirmation_required := clinical_workflow_rule_on\([^;]*'prescription\.allergies_read_before_signing'\)/);
 assert.match(read("services/clinical-core/db/runtime-authority/R1217__m08_allergies_never_assessed_runtime_scope.sql"),/GRANT EXECUTE ON FUNCTION medication_allergy_status\(uuid,uuid\) TO medicuria_clinical_runtime/);
});
test("a medicine that matches a recorded allergy waits for the doctor's own reason, in words",async()=>{
 const {matchLines,matchReasonReady}=await import("../apps/web/lib/medication/allergy-match.mjs");
 const matches=[{allergyId:"a",substance:"Penicillin",kind:"SAME_FAMILY",family:"BETA_LACTAM"}],calls=[];
 const call=async(m,route,body)=>{calls.push({route,body});return route.startsWith("detail/")?ok({status:"DRAFT",version:1,currentRevision:7,allergyMatches:matches,allergyMatchReasonRequired:true}):ok({});};
 assert.deepEqual(await sendToPharmacy(call,"o","c",D,true),{sent:false,reason:"allergy_match_reason_required",matches});
 assert.ok(!calls.some(c=>c.route.startsWith("authorize/")));
 assert.deepEqual(await sendToPharmacy(call,"o","c",D,true,{allergyMatchReason:" Tolerated before "}),{sent:true});
 assert.equal(calls.at(-1).body.allergyMatchReason,"Tolerated before");
 assert.deepEqual(matchLines(matches,true),["Penicillin · même famille : pénicillines et antibiotiques proches"]);assert.deepEqual(matchLines(null,false),[]);
 assert.equal(matchReasonReady(" x "),false);assert.equal(matchReasonReady("ok"),true);
 const sql=read("services/clinical-core/db/migration/V1357__m08_medicine_compared_with_allergies.sql");
 assert.match(sql,/match_reason IS NOT NULL OR NOT confirmation_required/,"the database asks under the same setting");
 for(const f of ["apps/web/components/consultation/ConsultationDrawers.tsx","apps/web/components/medication/MedicationWorkbench.tsx"])assert.match(read(f),/<AllergyMatchNotice /);
 assert.match(read("apps/workforce-mobile/src/consult/OrderPanels.tsx"),/allergyMatchWhy/);
});
