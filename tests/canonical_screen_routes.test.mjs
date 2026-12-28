/**
 * Every registered screen has one plain address, older addresses only redirect, and a screen that is not switched on shows no form.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const canonical=JSON.parse(read("registers/canonical-screens.json")).screen_register;
const routes=JSON.parse(read("registers/screen-routes.json")).screens;
test("each registered screen has exactly one address, and it is the address the web app uses",()=>{
 assert.equal(new Set(canonical.map(s=>s.id)).size,canonical.length);
 assert.deepEqual(routes.map(r=>r.screen_id),canonical.map(s=>s.id));
 assert.equal(new Set(routes.map(r=>r.route)).size,routes.length);
 for(const r of routes)assert.equal(r.route,screenPath(r.screen_id),r.screen_id);
});
test("the older module addresses only redirect, and a workbench never links to one",()=>{
 for(const [slug,name] of [["scheduling","Scheduling"],["referrals","Referral"],["integrations","Integration"]]){
  const old=read("apps/web/app/workforce/"+slug+"/[screen]/page.tsx");
  assert.ok(old.includes("redirect(screenPath(screen))"),slug);
  assert.ok(!old.includes("Workbench"),slug);
  assert.ok(!/["'`]\/workforce\//.test(read("apps/web/components/"+slug+"/"+name+"Workbench.tsx")),slug+" links screens only through screenPath");
 }
 assert.ok(read("apps/web/app/workforce/operations/[module]/[screen]/page.tsx").includes("redirect(screenPath(screen))"));
});
test("domain workstations cannot claim server mutation, PHI persistence, or clinical acceptance",()=>{
 const source=readFileSync(new URL("../apps/web/app/workforce/clinical/UnintegratedScreen.tsx",import.meta.url),"utf8");
 assert.ok(source.includes("data-domain-state=\"unintegrated\""));
 assert.ok(!source.includes("fetch(")&&!/<(form|input|select|textarea)\b/.test(source),"a function that is not switched on shows no form and reads nothing");
 assert.ok(!source.includes("localStorage"));
 assert.ok(!source.includes("indexedDB"));
 assert.ok(!source.includes("method:\"POST\""));
 assert.ok(!source.includes("method:\"PUT\""));
 assert.ok(!source.includes("method:\"PATCH\""));
 assert.ok(!source.includes("method:\"DELETE\""));
});
test("both document catalogue families remain linked without clinical issuance",()=>{
 const source=readFileSync(new URL("../apps/web/app/workforce/clinical/[screenId]/page.tsx",import.meta.url),"utf8");
 assert.ok(source.includes('if(screenId==="M31-S03")return <TemplatePreview'),"M31-S03 is the module's template preview");
 const unified=readFileSync(new URL("../apps/web/app/hospital-documents/UnifiedHospitalDocuments.tsx",import.meta.url),"utf8");
 const printables=readFileSync(new URL("../apps/web/app/ui/printables/PrintLibraryClient.tsx",import.meta.url),"utf8");
 assert.ok(unified.includes('<Link href="/ui/printables">'),"the hospital document catalogue links to the print library");
 assert.ok(printables.includes('<Link href="/hospital-documents">'),"the print library links back to the hospital document catalogue");
});
test("new M01 and M03 read screens map to real services, not disabled generic placeholders",()=>{
 const source=readFileSync(new URL("../apps/web/app/workforce/clinical/[screenId]/page.tsx",import.meta.url),"utf8");
 assert.ok(source.includes('content:<TriageReassessmentReview/>')&&source.includes('content:<TriageCommandPanel screen="M03-S04"/>'),"M03-S04 shows the case timeline and the reassessment as two tabs");
 assert.ok(source.includes('if(screenId==="M03-S05")return <TriageCommandPanel screen="M03-S05"/>;'),"M03-S05 is one list of pending handovers in the command panel");
 assert.ok(source.includes('if(screenId==="M01-S01"||screenId==="M01-S03")return <PatientIdentityPanel screen={screenId}/>;'),"M01-S01 and M01-S03 are the registry search and identity profile");
 const api=readFileSync(new URL("../apps/web/app/api/clinical/triage/[patientId]/[caseId]/history/route.ts",import.meta.url),"utf8");
 assert.ok(api.includes("readTriageAudit(request,patientId,caseId)"));
});
