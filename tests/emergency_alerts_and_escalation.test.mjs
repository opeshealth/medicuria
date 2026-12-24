// Escalation, triage priority, critical limits and urgent alert receivers (22 December 2026). Reads the sources, and runs the alert list with a
// synthetic record service. No PostgreSQL, no browser; never clinical acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const J="services/clinical-core/src/main/java/org/medicuria/",DB="services/clinical-core/db/";
const grant=(persona,audience)=>read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l.startsWith(persona+"|"+audience+"|")).flatMap(l=>l.split("|")[3].split(","));

test("whoever assesses may escalate, and the triage nurse sets the priority",()=>{
 assert.match(read("apps/web/lib/triage-connected.mjs"),/ESCALATION_RAISED[^\n]*triage:assess/);
 assert.match(read(J+"triage/TriagePriorityService.java"),/raiseManualEscalation[\s\S]{0,200}"triage:assess"/);
 assert.match(read(J+"triage/TriageAuthenticatedCommandGateway.java"),/"ESCALATION_RAISED"[^\n]*"triage:assess"/);
 assert.ok(grant("triagenurse","clinical").includes("triage:prioritize"));
 for(const nurse of ["wardnurse","midwife"])assert.ok(grant(nurse,"clinical").includes("triage:prioritize"),nurse+" sets the priority of the triage they do");
});
test("an escalation leaves one event of identifiers only, and both programs relay it",()=>{
 const relay=read(J+"triage/TriageEscalationRelay.java"),policy=read(DB+"runtime-authority/R1220__m03_triage_escalation_outbox_scope.sql");
 assert.match(relay,/Map\.of\("caseId",[^;]*"patientId",[^;]*"severity","CRITICAL"\)/);
 for(const word of ["triage_escalation","triage.escalation.raised"]){assert.ok(relay.includes('"'+word+'"'));assert.ok(policy.includes("'"+word+"'"),"the row policy lets the event be written");}
 for(const root of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"]){const s=read(J+root);assert.ok(/alertingEscalations\([\w.]*TriageEscalationRelay::raise\)/.test(s),root);assert.ok(s.includes("TriageEscalationRelay.configured("),root);}
});
test("the doctor can start treatment while no priority is set",()=>{
 const s=read("apps/web/components/dashboards/triage/emergency/EdCase.tsx");
 assert.match(s,/role==="doctor"&&\(DOCTOR_STAGES\.has\(row\.stage\)\|\|WAITING_DOCTOR\.has\(row\.stage\)&&!state\?\.stage&&!state\?\.outcome\)/);
 assert.match(s,/if\(!DOCTOR_STAGES\.has\(row\.stage\)\)\{setNotice\(why\?refusalText\(why,fr\)/,"a refusal is said, and the patient stays on this record");
});
test("critical limits have proposers and an approver, and one or two people is a hospital rule",()=>{
 assert.deepEqual(["policy_read","policy_propose","policy_review"].map(r=>grant("contentclinicalreviewer","clinical").includes("observation:"+r)),[true,true,true]);
 assert.deepEqual(["policy_read","policy_propose","policy_review"].map(r=>grant("clinician","clinical").includes("observation:"+r)),[true,true,false]);
 assert.ok(read(J+"workflowrules/WorkflowRule.java").includes('("observation.policy_second_person",false)'));
 const sql=read(DB+"migration/V1220__m06_who_approves_a_critical_limit.sql");
 assert.match(sql,/\('observation\.policy_second_person', false\)/);
 assert.match(sql,/reviewed_by <> proposed_by OR second_person_required IS FALSE/);
 assert.doesNotMatch(sql,/INSERT INTO observation_policy_versions/,"no limit is supplied");
 const [rule]=JSON.parse(read("registers/facility-settings.d/observation-critical-limits.json"));
 assert.equal(rule.key,"workflowRules.observation.policy_second_person");assert.equal(rule.default,false);assert.equal(rule.web.write.fixed.key,"observation.policy_second_person");
});
test("the vital signs pages say when no critical limit is set",()=>{
 const s=read("apps/web/components/observations/NoCriticalLimits.tsx");
 assert.ok(s.includes("No critical limits are set.")&&s.includes("Aucune limite critique n’est définie."));
 for(const f of ["components/nursing/NurseVitalsRecord.tsx","components/observations/ObservationCapture.tsx"])assert.match(read("apps/web/"+f),/<NoCriticalLimits lang=/,f);
 assert.ok(read(J+"observation/ObservationGovernanceHttpHandler.java").includes("criticalLimitsSet(a)"));
 assert.ok(read("contracts/openapi/medicuria-m06-observation-governance-v1.json").includes('"criticalLimitsSet"'));
});
test("an update sets the urgent alert receivers, never the demo accounts, and never fails because of them",()=>{
 for(const f of ["deploy/synthetic/upgrade.sh","deploy/release/deploy.sh"]){
  const line=read(f).split("\n").find(l=>l.includes("set-urgent-alert-receivers.sh --apply ||"));
  assert.ok(line,f);assert.ok(!line.includes("--with-demo-accounts"));
 }
});
test("one hidden page title on the imaging and stock homes; small sizes and the long laboratory message",()=>{
 for(const f of ["imaging-drawn/ImagingDrawnPages.tsx","stock-office/StockOfficePages.tsx"]){const s=read("apps/web/components/"+f);assert.ok(!s.includes('<b role="heading"'),f);assert.ok(s.includes('<h1 id="my-work"'),f);}
 assert.match(read("apps/web/components/dashboards/diagnostics/pharmacy-home.module.css"),/\.phStock li a\{[^}]*min-height:24px/);
 assert.match(read("apps/web/components/lab/lab-drawn-overrides.module.css"),/\.toast\{[^}]*max-width:calc\(100vw - 32px\);white-space:normal/);
 assert.match(read("apps/web/styles/drawn/4-reception.css"),/\.cx-cols em\{font-style:normal;font-size:12px/);
 assert.match(read("apps/web/styles/drawn/8-imaging.css"),/\.cols div\{[^}]*font-size:12px/);
});
