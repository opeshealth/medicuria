/**
 * The delivery record of the seven operations modules matches the screen register, and its named sources exist.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {langText,langTables} from "./helpers/ops_lang_text.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const d=JSON.parse(read("registers/operations-seven-delivery-2026-11-06.json"));
const canonical=JSON.parse(read("registers/canonical-modules.json"));
const screens=JSON.parse(read("registers/canonical-screens.json")).screen_register;
test("Seven module delivery ledger matches canonical IDs/counts and does not fake production completion",()=>{
 assert.equal(d.schema,"medicuria.operations.seven.delivery.v1");
 assert.equal(d.targetModuleCount,7);
 assert.equal(d.interactiveCanonicalScreenRoutes,35);
 assert.equal(d.domainTablesWithForcedRls,14);
 assert.equal(d.modules.length,7);
 assert.equal(new Set(d.modules.map(x=>x.id)).size,7);
 assert.equal(d.modules.reduce((n,x)=>n+x.canonicalScreens,0),35);
 for(const m of d.modules){
  assert.ok(canonical.module_register.some(x=>x.id===m.id));
  assert.equal(screens.filter(x=>x.module===m.id).length,m.canonicalScreens);
  assert.ok(m.javaWorkflowFoundations);
  assert.equal(m.interactiveScreenRoutes,m.canonicalScreens);
  assert.equal(m.staticPreviewScreens,0);
  assert.equal(m.moduleSpecificPersistence,true);
  assert.equal(m.domainSpecificReadModel,true);
  assert.equal(m.fullOperationalIntegration,false);
  assert.equal(m.productionCompleted,false);
  assert.equal(m.accepted,false);
  assert.ok(m.unresolved.length>=3);
 }
 assert.equal(d.actualProductionModulesCompleted,0);
 assert.equal(d.clinicalOrOperationalScreenAccepted,0);
 assert.equal(d.clinicalRelease,"DENIED");
 assert.equal(d.dependencies.oidcProductionSessionFlowEndToEndVerified,false);
 assert.equal(d.dependencies.realHospitalRosterIssuerIntegrated,false);
 assert.equal(d.globalEngineeringBacklogClosed,false);
 assert.equal(d.dependencies.authoritativeWorkforceGrant,true);
});
test("Delivery ledger sources exist and the REAL operations screens carry their fail-closed safety text",()=>{
 for(const file of [d.sources.plan,d.sources.postgres,d.sources.uiContracts,d.sources.screenFlows,d.sources.webWorkstations]){
  assert.ok(existsSync(new URL("../"+file,import.meta.url)),file);
 }
 const workbench=read("apps/web/components/OperationsWorkbench.tsx");
 const ui=workbench+" "+langText;
 // Unauthenticated users see a sign-in gate and no patient or facility data.
 assert.match(ui,/Verified staff sign-in required/);
 assert.match(ui,/No patient or facility information is displayed before approval/);
 // Missing identity/roster/shift requirements block operations rather than degrade.
 assert.match(ui,/Operations remain blocked if any requirement is missing/);
 assert.match(ui,/requires an HTTPS identity provider, a protected facility API, a trusted workforce roster/);
 // Verify the rendered warning and its two translations against the current workbench.
 assert.match(workbench,/t\("wb\.workflowGate",\s*\{gate:\s*safetySentence\}\)/);
 assert.equal(langTables.en["wb.workflowGate"],"{gate}. Your permissions and any required independent verification still apply.");
 assert.equal(langTables.fr["wb.workflowGate"],"{gate}. Vos droits et les vérifications indépendantes requises restent applicables.");
 // Authorized-only data language: nothing is presented without a verified session.
 // 32b074062 (plain wording) replaced "No authorized records are available for this workstation" with a plain empty state;
 // the list is still only filled from the authorized scoped read, and the sign-in gate above still comes first.
 assert.match(workbench,/viewItems\.length===0\?<StateMessage kind="empty" message=\{lang==="fr"\?"Rien n'est enregistré ici pour le moment\.":"Nothing is recorded here yet\."\}\/>/);
 // Every canonical flow declares a non-empty workflow safety gate that the workbench renders.
 const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
 for(const [id,flow] of Object.entries(flows)){
  assert.match(String(flow.safety),/^[a-z_]+$/,id);
 }
 assert.match(ui,/flow\.safety/);
 // The ledger itself must still deny release and acceptance.
 assert.equal(d.clinicalRelease,"DENIED");
 assert.equal(d.actualProductionModulesCompleted,0);
});
