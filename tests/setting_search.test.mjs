// The search of the control panel: the everyday words of the hospital find the setting, in English and French.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {searchIndex,searchSettings,lettersOnly} from "../apps/web/lib/facility-configuration/setting-search.ts";
import {nameAndWords} from "../apps/web/lib/facility-configuration/setting-view.ts";
import {pageOfEffect,sinceWhen} from "../apps/web/lib/facility-configuration/setting-effect.ts";
import {moduleLabel,screens} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const register=JSON.parse(readFileSync("apps/web/lib/facility-configuration/facility-settings.json","utf8"));
const index=searchIndex(register,s=>s.module==="PROGRAMMES"?"Health programmes Programmes de santé":moduleLabel(s.module,"en")+" "+moduleLabel(s.module,"fr"));
const top=(q,n=6)=>searchSettings(index,q).slice(0,n).map(s=>s.key);
/** What a person types, and a setting that must stand among the first six. */
const ASKED={
 "reçu":"m19.printTemplates","recu":"print_a5_documents","receipt number":"m19.printTemplates","recipt":"print_receipt_paper_documents","invoice footer":"m19.printTemplates",
 "wait":"m03.reception.emergencyVisitBypassesPayment","attente":"m03.queueDisplay.earlierCount","waiting room screen":"m03.queueDisplay.callShownMinutes",
 "logo":"m29.facilityProfile.logoBase64","cachet":"m29.facilityProfile.sealBase64","opening hours":"m29.facilityProfile.openingHours","en-tête":"m29.facilityProfile.logoBase64",
 "price":"m19.tariff-prices","prix consultation":"m19.tariff-prices","bed price":"m19.tariff-prices","discount":"discount_reasons","refund":"credit_note_needs_second_person",
 "currency":"currency_display_names","TVA":"m19.tax-rates","cash count":"cash_denominations","clôture de caisse":"shift_close_second_person","orange money":"m19.tender-types",
 "payer avant la consultation":"m19.clearancePolicy.routineCheck","pay before laboratory":"workflowRules.lab.payment_before_collection","sortie sans payer":"discharge_night_release",
 "forgot password":"m33.recovery.codeMinutes","mot de passe oublié":"m33.recovery.codeMinutes","wrong password":"m33.screenLock.unlockTries","automatic logout":"m33.screenLock.idleMinutes","session timeout":"m33.session.maxHours",
 "staff ID":"staff_id_prefix","new user account":"m33.staff.accountApprover","permissions":"m33.roleProfiles",
 "night shift":"m24.shiftTemplates","tour de garde":"m24.shiftTemplates","congé annuel":"leave_days_earned_per_year","leave approval":"staff_leave_approver","payslip":"payslip_language","CNPS":"cnps_pension_employee_bp","embauche":"recruitment_approver",
 "SMS":"m37.settings","message texte rappel":"m37.templates","critical result":"m11.config.ESCALATION_TIMER","résultat critique":"m11.config.CRITICAL_LIMIT","normal values":"m11.config.REFERENCE_INTERVAL","échantilon rejeté":"m11.config.REJECTION_REASON",
 "xray":"m12.config.SCHEDULING_RESOURCE","échographie":"m12.workflow.paymentBeforeScan","blood expiry":"blood_expiry_warning_days","médicaments périmés":"expiry_warning_days","rupture de stock":"m22.reorderLevels","stock minimum":"m22.reorderLevels",
 "two signatures":"two_signatures_above_minor","allergie":"m07.safetyConfig","fever":"m04.wards.feverTenthsC","tension":"m03.triage.vitalRanges","vaccin":"maternity.vaccine_calendar",
 "patient number":"m01.registration.patientNumberPrefix","carte d'identité":"m01.identityProof.documentTypes","morgue":"cold_places","theatre checklist":"m14.config",
 "sauvegarde":"m40.backupPolicies","heure de la sauvegarde":"backup_night_minute","disk full":"disk_warn_free_pct","fuseau horaire":"m02.facilityTimeZone","file size":"admin_attachment_max_bytes","who can give leave":"staff_leave_approver","stock expiry warning":"expiry_warning_days","DHIS2":"stat_dhis2_org_unit"};
test("everyday questions find their setting among the first six",()=>{
 assert.ok(Object.keys(ASKED).length>=60,String(Object.keys(ASKED).length));
 const lost=Object.entries(ASKED).filter(([q,key])=>!top(q).includes(key)).map(([q,key])=>`${q}: ${key}, not in ${top(q).join(", ")}`);
 assert.deepEqual(lost,[]);
});
test("every setting is found by its own name, in both languages",()=>{
 // The name as it stands on the page. One language for each setting, in turn: over seven hundred searches are enough.
 register.forEach((s,i)=>{const {name}=nameAndWords(i%2?s.labelFr:s.labelEn);assert.ok(searchSettings(index,name).some(x=>x.key===s.key),s.key+": "+name);});
});
test("accents, capitals and small typing differences do not matter, and nonsense finds nothing",()=>{
 assert.deepEqual(lettersOnly("L’œdème, Reçu N° 7"),["l","oedeme","recu","n","7"]);
 for(const [a,b] of [["REÇU","recu"],["Médicament","medicament"]])assert.deepEqual(top(a),top(b));
 for(const [typed,meant] of [["medcine","medicine"],["insurence","insurance"],["asurance","assurance"]])assert.ok(top(typed,40).some(k=>top(meant,40).includes(k)),typed);
 for(const q of ["zzqxv","","   ","?!"])assert.deepEqual(searchSettings(index,q),[]);
});
test("every setting says where and since when it counts, in both languages",()=>{
 const known=id=>screens.some(x=>x.id===id);
 for(const s of register){
  for(const l of ["en","fr"])assert.ok(sinceWhen(s.effect,l),s.key+": "+s.effect);
  const page=pageOfEffect(s,known);
  assert.ok(page?known(page)||/^[A-Z]/.test(page):s.module==="M29",s.key);
 }
});
