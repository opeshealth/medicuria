/**
 * Deaths, complaints, copies of the record and draft notes: one signed death per patient, a draft that saves itself, and reports that
 * count the same list.
 * Needs the installed npm packages; no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {certificateSections,civilBody} from "../apps/web/lib/beds/death-register.ts";
import {createRequire} from "node:module";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const J="services/clinical-core/src/main/java/org/medicuria/";
const ts=createRequire(new URL("../apps/web/package.json",import.meta.url))("typescript");
const load=p=>{const m={exports:{}};new Function("module","exports",ts.transpileModule(read("apps/web/"+p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports);return m.exports;};

test("every figure of deaths reads the same list, which holds the signed deaths",()=>{
 const m=read(J+"statistics/MortalityArea.java");
 assert.match(read(J+"facility/api/DeathReads.java"),/UNION ALL SELECT tenant_id,facility_id,confirmation_id[^"]*FROM death_confirmations/);
 // One list for all: confirmed outcomes, signed deaths and the deaths confirmed in the emergency department.
 assert.match(m,/String DEATHS=DeathReads\.deaths\(EmergencyDeathReads\.confirmed\("DECEASED"\)\);/);
 assert.match(m,/String EXITS=DeathReads\.exits\(DEATHS\);/);
 assert.doesNotMatch(m,/FROM (encounter_outcomes|death_confirmations|emergency_case_events)\b/);
 assert.match(read(J+"facility/api/DeathReads.java"),/FROM encounter_outcomes WHERE outcome='DECEASED' AND status='CONFIRMED'/);
 assert.match(read(J+"facility/api/DeathReads.java"),/UNION ALL SELECT e\.tenant_id[^"]*FROM \("\+emergency\+"\) e\) z/);
 assert.match(read(J+"facility/api/DeathReads.java"),/NOT "\+DeathMarks\.correctedSince/);
 for(const f of ["TriageArea","MaternityArea","StatRecordsSources"])assert.match(read(J+"statistics/"+f+".java"),/MortalityArea\.DEATHS/,f);
 assert.doesNotMatch(read(J+"statistics/MaternityArea.java"),/FROM encounter_outcomes o/);
});
test("a second signed death of one patient is refused with its own code",()=>{
 const code="death_already_recorded";
 assert.ok(read("services/clinical-core/db/migration/V1239__m04_one_signed_death_per_patient.sql").includes(code));
 assert.ok(read(J+"facility/AdtWorkflowJdbc.java").includes(code));
 assert.match(read(J+"facility/DeathConfirmationHttpHandler.java"),/"death_already_recorded"[^;]*->409/);
});
test("a draft note saves itself after a pause, only while it is a draft",()=>{
 const n=read("apps/web/components/notes/NoteWorkbench.tsx");
 assert.match(n,/if\(!editorDirty\|\|status!=="DRAFT"\)return;/);assert.match(n,/autoSave\.current\(\)/);
 assert.doesNotMatch(n,/localStorage/);
});
test("reception and the ward register a complaint without reading any",()=>{
 const rows=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l.includes("gov:complaints_register"));
 assert.deepEqual(rows.map(l=>l.split("|").slice(0,2).join("|")).sort(),["registrar|operations","wardmanager|operations"]);
 assert.ok(rows.every(l=>!l.includes("gov:complaints_manage")));
 for(const p of ["dashboards/office/ReceptionPages.tsx","analytics/director/Quality.tsx"])assert.match(read("apps/web/components/"+p),/<RegisterComplaint /);
});
test("an emergency access without a review shift is due after the hospital's hours",()=>{
 const q=read("services/identity/db/break_glass_review_delay_v1.sql");
 assert.match(q,/DEFAULT 24/);assert.match(q,/COALESCE\(s\.shift_until,LEAST\(g\.expires_at,g\.revoked_at\)/);
 assert.ok(read("services/identity/db/restore-order.txt").includes("break_glass_review_delay_v1.sql"));
});
test("the deaths register is read by year and holds the civil registration and the codes",()=>{
 const empty={declaredOn:"",actNumber:"",registryOffice:"",codeDirect:"",codeDueTo:"",codeUnderlying:""};
 assert.equal(civilBody(empty,0).why,"empty");assert.equal(civilBody({...empty,actNumber:"12"},0).why,"actDay");assert.equal(civilBody({...empty,codeDirect:"??"},0).why,"code");
 assert.deepEqual(civilBody({...empty,declaredOn:"2026-12-20",codeUnderlying:" j18.9 "},1).body,{expectedRevision:1,declaredOn:"2026-12-20",codeUnderlying:"J18.9"});
 const death={confirmationId:"c",patientId:"p",encounterId:"e",confirmedBy:"d",confirmedAt:"2026-12-20T10:00:00Z",causeDirect:"Pneumonia",causeDueTo:null,causeUnderlying:null,manner:"NATURAL",corrected:false,civil:null};
 const paper=certificateSections(death,undefined,null,x=>x,"fr").flatMap(s=>s.rows);
 assert.equal(paper.find(([k])=>k==="Nom")[1],null,"what is not known stays empty");assert.equal(paper.find(([k])=>k==="Circonstance")[1],"Naturelle");
 const sql=read("services/clinical-core/db/migration/V1330__m04_death_civil_registration.sql");
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/append-only/);
 const m=read(J+"statistics/MortalityArea.java");
 assert.doesNotMatch(m,/notCaptured\("mortality\.deaths_pending_cause_coding"/);assert.match(m,/r\.count\("mortality\.deaths_declared_to_civil_registry"/);
 for(const f of ["wards-maternity/WardLists.tsx","dashboards/triage/emergency/EmergencyViews.tsx"])assert.match(read("apps/web/components/"+f),/<DeathRegister /);
});
test("every kind of record that is opened can be written and has its words",()=>{
 const kinds=[...read(J+"persistence/ClinicalAuditEntry.java").matchAll(/"([a-z_]+:read)"/g)].map(m=>m[1]);
 assert.equal(kinds.length,11);
 const check=read("services/clinical-core/db/migration/V1331__record_read_audit_medicines_allergies_nursing.sql"),words=read("apps/web/lib/dashboards/doctor.mjs");
 for(const k of kinds){assert.ok(check.includes("'"+k+"'"),k);assert.ok(words.includes('"'+k+'":['),k);}
});
test("the record has a timeline that names each service and what is not in it",()=>{
 assert.match(read("apps/web/components/encounters/PatientRecord.tsx"),/timeline:\(\)=><RecordTimeline /);
 const t=read("apps/web/components/encounters/RecordTimeline.tsx");
 for(const w of ["dose-administration/proxy/mar","nursing/proxy/encounters","blood-bank/proxy/units","limits:"])assert.ok(t.includes(w),w);
});
test("a patient asks for a copy of the record from the portal, and incidents reach management in both deployments",()=>{
 assert.match(read("apps/web/components/patient-portal/PatientPortal.tsx"),/label=\{x\.askCopy\}/);
 assert.equal(read("apps/web/components/patient-portal/portal-text.ts").split("askCopyBody:").length,3);
 for(const f of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"]){const root=read(J+f);
  for(const w of ["IncidentAlertRelay.configured(","PatientProofRevocationRelay.configured(","deathConfirmations.inZone(facilityZone)"])assert.ok(root.includes(w),f+" "+w);}
});
