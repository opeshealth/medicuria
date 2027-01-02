/** Wards, nursing and triage pages follow the control panel: isolation warning, batch and expiry of a dose, and words that do not contradict a setting. */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n"),A="apps/web/components/";
const board=read(A+"beds/BedBoard.tsx"),dose=read(A+"dose-administration/DoseAdministrationWorkbench.tsx"),words=read(A+"dose-administration/dose-administration-i18n.ts");
/** The isolation question as the page asks it, with the hospital's answer given. */
const note=(reply,lang="en")=>{
 const src=board.match(/ const isolationNote=async[\s\S]*?\n };\n/)[0],calls=[];
 const make=new Function("metaOf","bff","lang","ISO_LABEL",stripTypeScriptTypes(src)+"return isolationNote;");
 return {calls,ask:make(b=>b,async(...a)=>{calls.push(a);return reply;},lang,{AIRBORNE:{en:"airborne",fr:"air"}})};
};
const ORDINARY={iso:"NONE"},ROOM={iso:"AIRBORNE"};

test("leaving an isolation bed for an ordinary one is asked first, unless the hospital switched it off",async()=>{
 const on=note({ok:true,data:{values:{isolationWarning:true}}});
 assert.match(await on.ask("AIRBORNE",ORDINARY),/leaves an isolation bed \(airborne\)/);
 assert.deepEqual(on.calls[0],["beds","GET","ward-observation-settings"]);
 assert.equal(await note({ok:true,data:{values:{isolationWarning:false}}}).ask("AIRBORNE",ORDINARY),"");
 assert.match(await note({ok:false},"fr").ask("AIRBORNE",ORDINARY),/quitte un lit d'isolement \(air\)/);
 const quiet=note({ok:true,data:{}});
 assert.equal(await quiet.ask("NONE",ORDINARY),"");assert.equal(await quiet.ask("AIRBORNE",ROOM),"");assert.equal(quiet.calls.length,0);
});
test("both ways of moving a patient ask it",()=>{
 assert.match(board,/sureIfNoted\(t\.transfer,to,await isolationNote\(move\.iso,to\)\)/);
 assert.match(board,/await isolationNote\(metaOf\(from\)\.iso,bed\)/);
 assert.match(board,/setMove\(\{ward,beds,bedId:"",from:b\.bed,iso:metaOf\(b\)\.iso\}\)/);
 assert.match(board,/safetyNotesFor\(b\)\+extra/);
});
test("the dose page asks batch, expiry and site as the hospital set them, in both languages",()=>{
 assert.match(dose,/batchAsked=pick\.data\?\.batchAndExpiryRequired!==false/);
 assert.match(dose,/batchNumber:lot/);assert.match(dose,/productExpiry:expiry/);assert.match(dose,/import \{[^}]*facilityToday/);
 for(const k of ["batch","expiry","sitePlace","batchMissing","packExpired"])assert.equal(words.split(new RegExp("[ ,]"+k+":\"")).length,3,k);
});
test("no page says a second person is always needed where the hospital decides",()=>{
 assert.doesNotMatch(read(A+"triage/AcuityPolicyGovernance.tsx"),/a different person activates|Awaiting a second person/);
 assert.doesNotMatch(read(A+"nursing/NurseInpatientExtras.tsx"),/a second nurse approves"/);
 assert.doesNotMatch(read(A+"wards-maternity/InpatientRecord.tsx"),/Planned by one person, authorised by another/);
 assert.match(read(A+"wards-maternity/ward-record-spec.ts"),/type:"panel",label:\["A discharge is authorised by another person"/);
 assert.doesNotMatch(words,/and have a second person confirm the same check/);
});
test("arrival ways, rules by one person and dose details: the database, the register and the undo files agree",()=>{
 const M="services/clinical-core/db/migration/",sql=v=>read(M+v),ways=sql("V1570__m03_arrival_ways_of_the_hospital.sql"),one=sql("V1571__m04_m10_ward_rules_by_one_person_are_settings.sql"),later=sql("V1610__m09_unknown_dose_details_and_two_protected_rules.sql"),checked=sql("V1660__m10_who_checks_a_nursing_task_is_a_setting.sql"),dose=sql("V1572__m09_dose_details_not_given.sql");
 assert.match(ways,/arrival_mode/);
 const rules=JSON.parse(read("registers/facility-settings.d/ward-rules-by-one-person.json"));
 for(const r of rules){const key=r.key.replace("workflowRules.","");assert.ok((key.startsWith("medication.")?later:key==="nursing.task_verification_second_person"?checked:one).includes("'"+key+"'"),key);assert.equal(r.default,true);assert.equal(r.web.write.fixed.key,key);
  assert.ok(read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java").includes('"'+key+'"'),key);}
 assert.equal(rules.length,6);assert.match(one,/single_person_allowed/);
 assert.match(dose,/medication\.dose_batch_and_expiry/);
 // The older file touches no witness. In V1610 a dose with a witness, and fewer witnesses in the policy, always take another person.
 assert.match(later,/medication_admin_policy_loosens/);
 // A missing key is never read as "nothing loosened".
 for(const k of ["witnessRequiredFlags","manualIdentityMethods"])assert.ok(later.includes("COALESCE(p_new->'"+k+"', '[]'::jsonb)"),k);assert.match(later,/correctionWitnessRequired'\)::boolean, false\)/);assert.match(later,/entry_mode <> 'DOWNTIME' AND d\.witness_id/);
 assert.doesNotMatch(one.replace(/^\s*--.*$/gm,""),/witness|countersign/i);
});
test("a dose from the phone is kept without batch, expiry or place, and the ward manager sees it",()=>{
 assert.match(read("apps/web/lib/mobile-gateway.mjs"),/enteredOn:"PHONE"/);
 assert.match(read(A+"dashboards/nurse/NurseDashboard.tsx"),/charge&&<DosesToComplete/);
 const java=read("services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationJdbc.java");
 for(const code of ["batch_and_expiry_required","site_required"]){assert.ok(java.includes('"'+code+'"'),code);assert.ok(read("apps/web/lib/clinical/server-message.ts").includes(" "+code+":"),code);}
});
test("there is one set of task rules: the ward page writes nursing rules",()=>{
 const dialogs=read(A+"wards-maternity/WardDialogs.tsx");
 assert.match(dialogs,/nursingCall\("POST","policies",/);assert.doesNotMatch(dialogs,/"POST","ward-task-rules",/);
 assert.doesNotMatch(read("registers/facility-settings.d/ward-stays.json"),/m04\.wards\.taskRules/);
});
test("a dose is never impossible on the web: what is not known is said so with a reason, and an older page is accepted",async()=>{
 const {parseBody:norm}=await import("../apps/web/lib/dose-administration/dose-administration-bff.mjs");
 for(const f of [A+"nursing/NurseMedicationRound.tsx",A+"dose-administration/DoseAdministrationWorkbench.tsx"]){const p=read(f);assert.match(p,/detailsAsked:true/);assert.match(p,/unknown\?\{notKnownReason:/);assert.match(p,/!unknown&&batchAsked/);}
 const id="11111111-1111-4111-8111-111111111111",c={system:"urn:s",code:"X"},body={commandId:id,doseId:id,patientId:id,orderVersion:1,safetyRevision:1,medication:c,doseValue:"1",unit:c,route:c,occurredAt:"2026-12-27T08:00:00Z",entryMode:"REALTIME"};
 assert.ok(norm("administer",body));assert.ok(norm("administer",{...body,detailsAsked:true,notKnownReason:"Label torn"}));assert.equal(norm("administer",{...body,notKnownReason:"x"}),null);assert.equal(norm("administer",{...body,enteredOn:"PHONE"}),null);
});
test("the maternity page links to the specialty pages only while that module is on",()=>{
 const p=read(A+"wards-maternity/MaternityDrawn.tsx");assert.match(p,/noSpecialty=!useModuleOn\("M17"\)/);assert.equal(p.split("||noSpecialty").length,4);
});
