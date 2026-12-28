/**
 * The operations screens say that a verified sign-in is needed and show no data before it, in English and French.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {langText,langTables} from "./helpers/ops_lang_text.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("The operations screens carry their fail-closed safety text",()=>{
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
});
