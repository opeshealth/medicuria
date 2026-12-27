/** Billing pages, workers and help texts follow the hospital's own settings (repairs of 27 December 2026). */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {billingBody,billingFields,secondPersonWords} from "../apps/web/lib/facility-configuration/money-lists.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const java=f=>read("services/operations-core/src/main/java/org/medicuria/operations/"+f);
const cx=f=>read("apps/web/components/billing-and-cashier/cx/"+f);
const help=(file,key)=>JSON.parse(read("registers/facility-settings.d/"+file+".json")).find(s=>s.key===key);

test("the panel says who approves a new line: another person, the same one, or neither while the setting is not read",()=>{
 for(const l of ["en","fr"]){
  const two=secondPersonWords(true,true,l),one=secondPersonWords(false,true,l),none=secondPersonWords(undefined,true,l);
  assert.equal(new Set([two.note,one.note,none.note]).size,3);assert.equal(new Set([two.sent,one.sent,none.sent]).size,3);
 }
 assert.match(secondPersonWords(true,true,"en").note,/another person approves it/);
 assert.match(secondPersonWords(false,true,"en").sent,/Approve it to use it/);
 assert.doesNotMatch(secondPersonWords(false,false,"en").sent,/Approve it/,"whoever may not approve is not told to");
 assert.match(secondPersonWords(undefined,true,"en").note,/unless your hospital lets one person do both/);
 const list=read("apps/web/components/facility-configuration/control-panel/forms/BillingList.tsx");
 assert.match(list,/"price_needs_second_person"/);assert.match(list,/"billing_setup_needs_second_person"/);
});
test("the panel's price form asks for the reference only when the hospital does",()=>{
 const values={item:"LAB1|XAF",price:"5000",from:"2026-12-26",basisRef:""},c={digits:{XAF:0},at:"2026-12-26T09:00:00Z",today:"2026-12-26",start:d=>d};
 const off=billingBody("tariff-prices",values,c);assert.ok("body" in off);assert.equal("basisRef" in off.body,false);
 assert.deepEqual(billingBody("tariff-prices",values,{...c,askBasis:true}),{bad:"basisRef"});
 const basis=ask=>billingFields("tariff-prices","en",{askBasis:ask}).find(f=>f.name==="basisRef");
 assert.equal(basis(true).optional,false);assert.equal(basis(false).optional,true);assert.equal(basis(undefined).optional,true);
 // A tax rate always names its decision.
 assert.deepEqual(billingBody("tax-rates",{code:"TVA",rate:"19",basisRef:""},c),{bad:"basisRef"});
 assert.match(help("m19-drawn-pages","tariff_basis_reference_required").helpEn,/warning/,"the service keeps such a price, so the help does not say that it cannot be saved");
});
test("a button the hospital closed to the finance manager is closed before the form opens",()=>{
 const service=java("FacilitySettings.java"),contract=read("contracts/openapi/medicuria-operations-facility-settings-v1.json");
 assert.match(service,/m\.put\("closedToYou",closed\)/);assert.match(contract,/"closedToYou"/);
 for(const [page,key] of [["Books.tsx","finance_manager_may_create_bill"],["Books.tsx","finance_manager_may_reconcile"],["Books.tsx","finance_manager_may_propose_price"],["PriceListPage.tsx","finance_manager_may_propose_price"],
   ["Setup.tsx","finance_manager_may_propose_price"],["Setup.tsx","finance_manager_may_change_settings"],["ConsultationFee.tsx","finance_manager_may_propose_price"]]){
  assert.ok(cx(page).includes('"'+key+'"'),page+" "+key);assert.ok(service.includes('"'+key+'"'),key);
 }
 assert.match(read("apps/web/components/facility-configuration/control-panel/forms/BillingList.tsx"),/closedToYou\?*\.?[^\n]*finance_manager_may_propose_price/);
});
test("the second collector follows the pace of the hospital, and what is switched off is never charged later",()=>{
 const w=java("billing/FolioCaptureWorker.java");
 assert.match(w,/INTERVAL_SETTING/);assert.match(w,/IDLE_MAX_SETTING/);assert.doesNotMatch(w,/scheduleWithFixedDelay/);
 assert.equal(w.split("ChargeCaptureWorker.skipTo(core,s,").length,3,"doses and ward rounds both move their mark");
 assert.match(help("m19-charge-capture-pacing","charge_capture_interval_seconds").helpEn,/30 seconds/);
 const dose=help("inpatient-billing","emar_dose_billing");assert.match(dose.helpEn,/charged twice/);assert.match(dose.helpFr,/facturé deux fois/);
});
