import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const J="services/clinical-core/src/main/java/org/medicuria/";

test("every figure of deaths reads the same list, which holds the signed deaths",()=>{
 const m=read(J+"statistics/MortalityArea.java");
 assert.match(m,/UNION ALL SELECT tenant_id,facility_id,confirmation_id[^"]*FROM death_confirmations/);
 assert.match(m,/k\.state='CORRECTED'/);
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
 for(const p of ["dashboards/office/ReceptionPages.tsx","analytics/director/DirectorWorkspace.tsx"])assert.match(read("apps/web/components/"+p),/<RegisterComplaint /);
});
test("an emergency access without a review shift is due after the hospital's hours",()=>{
 const q=read("services/identity/db/break_glass_review_delay_v1.sql");
 assert.match(q,/DEFAULT 24/);assert.match(q,/COALESCE\(s\.shift_until,LEAST\(g\.expires_at,g\.revoked_at\)/);
 assert.ok(read("services/identity/db/restore-order.txt").includes("break_glass_review_delay_v1.sql"));
});
