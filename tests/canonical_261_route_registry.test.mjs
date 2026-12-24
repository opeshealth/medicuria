/**
 * The screen registers and the page router agree: each screen has one address, none is missing, and an unfinished screen is not reported
 * as finished clinical work.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

function read(path){return JSON.parse(readFileSync(new URL("../"+path,import.meta.url),"utf8"));}
const canonical=read("registers/canonical-screens.json").screen_register;
const routes=read("registers/screen-routes.json");
const implementation=read("registers/operational-screen-progress-v0.1.json");
const allowed=new Set(["api_read_subset_not_clinically_complete","nonclinical_functional","route_registered_domain_adapter_missing","existing_module_source_integrated_unaccepted","source_api_workflow_ci_verified_unaccepted"]);
// Screens whose nonclinical slice has since been replaced by real module source; every other slice keeps its original status.
const upgradedNonclinicalSlices=new Set(["M31-S01","M31-S03"]);
// Screens registered after the original 261 (fleet configuration, reliability posture and the statistician workspace). The historical registers cover the original 261 only.
const LATER=new Set(["M39-S06","M40-S07","M28-S21","M28-S22","M28-S23","M28-S24","M28-S25","M28-S26","M28-S27","M19-S08","M20-S07","M04-S08"]);
const integrated=new Map(implementation.rows.map(s=>[s.id,s]));
test("all 261 original and 9 later canonical IDs have exactly one real application URL with no route omissions",()=>{
 assert.equal(canonical.filter(s=>!LATER.has(s.id)).length,261);
 assert.equal(canonical.filter(s=>LATER.has(s.id)).length,LATER.size);
 assert.equal(canonical.length,273);
 assert.equal(routes.screens.length,273);
 assert.equal(new Set(canonical.map(s=>s.id)).size,273);
 assert.equal(new Set(routes.screens.map(s=>s.screen_id)).size,273);
 assert.equal(new Set(routes.screens.map(s=>s.route)).size,273);
 for(const [index,s] of canonical.entries()){
  const r=routes.screens[index];
  assert.equal(r.screen_id,s.id);
  assert.equal(r.module,s.module);
  assert.equal(r.route,(s.slug.startsWith("patient/")?"/portal/":"/workforce/")+s.slug);
  assert.equal(r.legacyRoute,"/workforce/clinical/"+s.id);
  assert.ok(allowed.has(r.implementation_status),s.id+" bad status");
  assert.equal(r.clinical_accepted,false);
  assert.equal(r.clinical_commands_enabled,false);
 }
});
test("route-only integration is never misreported as completed clinical work",()=>{
 assert.equal(routes.route_summary.registered,273);
 assert.equal(routes.route_summary.domainLocked,156);
 assert.equal(routes.route_summary.apiReadSubsets,16);
 assert.equal(routes.route_summary.nonclinicalFunctional,3);
 assert.equal(routes.route_summary.sourceApiCiVerified,16);
 // The 9 later screens are mounted module screens: 70 original ones plus 11.
 assert.equal(routes.route_summary.existingModuleSourceIntegrated,82);
 for(const id of LATER)assert.equal(routes.screens.find(r=>r.screen_id===id).implementation_status,"existing_module_source_integrated_unaccepted",id);
 assert.equal(routes.route_summary.clinicallyAccepted,0);
 assert.equal(implementation.routedScreenUrls,261,"the progress register is a historical record of the original 261");
 assert.equal(implementation.routeSlices,21);
 assert.equal(implementation.routeOnlyLocked,routes.route_summary.domainLocked);
 assert.equal(implementation.remainingWithoutOperationalRoute,routes.route_summary.domainLocked);
 assert.equal(implementation.nonclinicalFunctionalRoutes,routes.route_summary.nonclinicalFunctional);
 assert.equal(implementation.clinicallyAccepted,0);
 assert.equal(implementation.clinicallyCertifiedModules,0);
 assert.equal(implementation.clinicalRelease,"DENIED");
 const totals={};
 for(const r of routes.screens)totals[r.implementation_status]=(totals[r.implementation_status]||0)+1;
 assert.deepEqual(totals,{route_registered_domain_adapter_missing:156,api_read_subset_not_clinically_complete:16,nonclinical_functional:3,existing_module_source_integrated_unaccepted:82,source_api_workflow_ci_verified_unaccepted:16});
 // The summary is a claim about the rows: it must equal what the rows actually say.
 assert.equal(routes.route_summary.domainLocked,totals.route_registered_domain_adapter_missing);
 assert.equal(routes.route_summary.apiReadSubsets,totals.api_read_subset_not_clinically_complete);
 assert.equal(routes.route_summary.nonclinicalFunctional,totals.nonclinical_functional);
 assert.equal(routes.route_summary.existingModuleSourceIntegrated,totals.existing_module_source_integrated_unaccepted);
 assert.equal(routes.route_summary.sourceApiCiVerified,totals.source_api_workflow_ci_verified_unaccepted);
});
test("all 40 modules and shared routing families are covered, with explicit data groups",()=>{
 assert.equal(new Set(canonical.map(s=>s.module)).size,41);
 assert.deepEqual(new Set(canonical.map(s=>s.layout)),new Set(["F","L","D","X","B","T","H"]));
 for(const s of canonical){
  assert.ok(s.name.trim());
  assert.ok(s.data_input_groups.trim(),s.id+" missing input groups");
  assert.ok(s.primary_action.trim(),s.id+" missing action intent");
 }
});
test("all 21 partial and nonclinical slices are preserved without shadowing",()=>{
 const source=readFileSync(new URL("../apps/web/app/workforce/clinical/[screenId]/page.tsx",import.meta.url),"utf8");
 for(const id of integrated.keys())assert.ok(canonical.some(x=>x.id===id));
 assert.equal(integrated.size,21);
 for(const s of integrated.values()){
  const r=routes.screens.find(x=>x.screen_id===s.id);
  const expected=s.category==="verified-api-read-subset"?"api_read_subset_not_clinically_complete":upgradedNonclinicalSlices.has(s.id)?"existing_module_source_integrated_unaccepted":"nonclinical_functional";
  assert.equal(r.implementation_status,expected,s.id);
 }
 assert.ok(source.includes("if(operational.has(screenId))"));
 assert.ok(source.includes("return <ClinicalReadWorkspace"));
 assert.ok(source.includes("return <TriageQueueWorkspace"));
 assert.ok(source.includes("return <StaffPreferences"));
 assert.ok(source.includes("return <UnintegratedScreen"));
 assert.ok(source.includes("notFound()"));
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
// M31-S01 and M31-S03 used to redirect to the two catalogues. They now open the M31 module screens (upgradedNonclinicalSlices above),
// so the pin checks that the two catalogues still exist and link to each other, instead of the retired redirects.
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
 for(const id of ["M01-S01","M03-S04","M03-S05"]){
  assert.ok(integrated.has(id),id+" is not in operational register");
  assert.equal(integrated.get(id).category,"verified-api-read-subset");
  assert.equal(routes.screens.find(x=>x.screen_id===id).implementation_status,"api_read_subset_not_clinically_complete");
 }
 assert.ok(source.includes('content:<TriageReassessmentReview/>')&&source.includes('content:<TriageCommandPanel screen="M03-S04"/>'),"M03-S04 shows the case timeline and the reassessment as two tabs");
 assert.ok(source.includes('if(screenId==="M03-S05")return <TriageCommandPanel screen="M03-S05"/>;'),"M03-S05 is one list of pending handovers in the command panel");
 assert.ok(source.includes('if(screenId==="M01-S01"||screenId==="M01-S03")return <PatientIdentityPanel screen={screenId}/>;'),"M01-S01 and M01-S03 are the registry search and identity profile");
 const api=readFileSync(new URL("../apps/web/app/api/clinical/triage/[patientId]/[caseId]/history/route.ts",import.meta.url),"utf8");
 assert.ok(api.includes("readTriageAudit(request,patientId,caseId)"));
});
