// Audit I18N-02: a server code that has no screen text is never turned into English words on a French screen.
// Refusal codes go through the shared serverMessage(); state, reason and action codes go through stateLabel().
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {errorText,label} from "../apps/web/components/allergies/allergy-i18n.ts";
import {failureText} from "../apps/web/lib/privacy/strings.ts";
import {reason,STRINGS as PRINT} from "../apps/web/lib/forms-and-documents/document-print.ts";
import {say,refusal,STRINGS as SIGN} from "../apps/web/lib/signing/strings.ts";
import {statusWord} from "../apps/web/lib/patient-portal/words.ts";
import {plainCode} from "../apps/web/lib/dashboards/plain-code.ts";

const FIXED=[
 "components/allergies/allergy-i18n.ts","components/allergies/AllergyWorkbench.tsx","components/clinical/GovernedConfigPanel.tsx",
 "components/EvidencePanel.tsx","components/evidence/EvidencePanel.tsx","components/billing-and-cashier/ui.tsx",
 "components/forms-and-documents/DocumentArchive.tsx","components/forms-and-documents/DocumentContentPanel.tsx","components/forms-and-documents/DocumentPrintPanel.tsx",
 "components/forms-and-documents/DocumentSigningPanel.tsx","components/forms-and-documents/RetentionCatalogueForm.tsx","components/forms-and-documents/TemplateFrame.tsx",
 "components/maintenance/AssetDetailScreens.tsx","components/maintenance/MaintenancePanel.tsx","components/maintenance/MaintenancePolicyForm.tsx",
 "components/MortuaryWorkbench.tsx","components/notifications/NotificationWorkbench.tsx","components/notifications/ProviderShare.tsx",
 "components/nutrition/Delivery.tsx","components/nutrition/Orders.tsx","components/OpsLang.tsx",
 "components/ProcurementExtPanel.tsx","components/ProcurementPanel.tsx","components/ProcurementGovernancePanel.tsx",
 "components/referrals/ReferralWorkbench.tsx","components/registry/MergeReversal.tsx","components/scheduling/SchedulingWorkbench.tsx",
 "components/transport/TransportActionsPanel.tsx","components/transport/TransportBoardPanel.tsx",
 "lib/forms-and-documents/document-print.ts","lib/privacy/strings.ts","lib/signing/strings.ts","lib/dashboards/plain-code.ts",
];
const ENGLISH_WORDS=/\.replaceAll\("_"," "\)|\.replace\(\/_\/g, ?" "\)/;

test("fixed screens no longer turn server codes into English words",()=>{
 for(const f of FIXED){
  const src=readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
  assert.ok(!ENGLISH_WORDS.test(src),f+" still turns a code into English words");
 }
 const portal=readFileSync(new URL("../apps/web/components/patient-portal/PatientPortal.tsx",import.meta.url),"utf8");
 assert.ok(!/\.code\.replaceAll\("_"," "\)/.test(portal),"patient portal refusals use serverMessage");
 const roleRoutes=readFileSync(new URL("../apps/web/components/notifications/RoleRoutes.tsx",import.meta.url),"utf8");
 assert.match(roleRoutes,/t\.refused\+serverMessage\(e,lang\)/);
});

test("an unknown refusal code reads as a French sentence on a French screen, with the code kept for support",()=>{
 for(const text of [errorText("fr","brand_new_refusal"),failureText("fr","brand_new_refusal"),reason("brand_new_refusal",PRINT.fr),refusal(SIGN.fr,"brand_new_refusal")]){
  assert.match(text,/La demande n’a pas été acceptée/);
  assert.match(text,/code d’assistance : brand_new_refusal/);
  assert.ok(!/brand new refusal/.test(text));
 }
 assert.match(errorText("en","brand_new_refusal"),/not accepted.*support code: brand_new_refusal/);
});

test("an unlisted state code uses the shared French state names",()=>{
 assert.equal(label("fr","nothing","CANCELLED"),"Annulé");
 assert.equal(say(SIGN.fr,"EXPIRED"),"Expiré");
 assert.equal(statusWord("ENTERED_IN_ERROR","fr"),"Saisi par erreur");
 assert.equal(plainCode("DISCHARGED","fr"),"Sorti");
 assert.equal(plainCode("SOME_NEW_CODE","en"),"Some new code","a code with no name is still shown as words, unchanged in meaning");
});

test("audit SY-14: a version or revision conflict tells the user to reload and check, in both languages",async()=>{
 const {serverMessage,isKnownServerCode}=await import("../apps/web/lib/clinical/server-message.ts");
 for(const code of ["conflict","stale_dispense","order_version_conflict","note_revision_mismatch","expected_version_mismatch"]){
  assert.match(serverMessage(code,"en"),/changed since you opened it\. Reload/,code);
  assert.match(serverMessage(code,"fr"),/a changé depuis son ouverture\. Rechargez/,code);
  assert.ok(isKnownServerCode(code),code);
 }
});

test("a service that is down is named as unreachable, never as a mistake in the record",async()=>{
 const {serverMessage,isKnownServerCode}=await import("../apps/web/lib/clinical/server-message.ts");
 for(const code of ["nursing_unavailable","notes_unavailable","medication_unavailable","portal_unavailable","hr_unavailable"]){
  assert.match(serverMessage(code,"en"),/^The service cannot be reached\./,code);
  assert.match(serverMessage(code,"fr"),/^Le service est injoignable\./,code);
 }
 assert.doesNotMatch(serverMessage("bed_unavailable","en"),/cannot be reached/,"a taken bed is not a service that is down");
});
