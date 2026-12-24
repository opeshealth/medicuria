// The consultation fee can be set in a few clicks by the right job, and a missing fee never stops care unless the hospital chose that (22 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {feePlace,feeProposal} from "../apps/web/lib/billing-and-cashier/consultation-fee.ts";
import {isAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8"),CX="apps/web/components/billing-and-cashier/cx/";

test("a fee is named by its consultation point, or is for every point",()=>{
 const points=[{code:"OPD1",name:"General clinic"}];
 assert.deepEqual(feePlace("ARRIVAL",points),{place:"",visit:""});assert.deepEqual(feePlace("OPD1",points),{place:"General clinic",visit:""});
 assert.deepEqual(feePlace("OPD1:FOLLOW_UP",points),{place:"General clinic",visit:"Follow-up"});assert.deepEqual(feePlace("OLD",points),{place:"OLD",visit:""});
 assert.deepEqual(feeProposal("OPD1","CON-1"),{sourceKind:"TRIAGE_ARRIVAL",sourceCode:"OPD1",chargeCode:"CON-1"});
});
test("the fee is chosen on the price list and approved in Billing setup, which is in the finance manager's menu",()=>{
 assert.ok(isAllowed("GET","consultation-fees/setup")&&!isAllowed("POST","consultation-fees/setup"));
 assert.match(read(CX+"PriceListPage.tsx"),/useFeeAct\(/);assert.match(read(CX+"Setup.tsx"),/<ConsultationFeeCard/);
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")).drawn;
 assert.ok(JSON.stringify(nav["JOB-FINANCEMANAGER"]).includes('"Billing setup"'));
 for(const job of ["JOB-FINANCEMANAGER","JOB-BILLINGANDINSURANCEOFFICER"])assert.ok(JSON.stringify(nav[job]).includes('"Price list"'),job);
});
test("the texts name the job and the page, in both languages, and never send staff to an administrator who cannot do it",()=>{
 const desk=read(CX+"CashierDesk.tsx"),words=read(CX+"words.ts");
 assert.doesNotMatch(desk,/An administrator sets the fee/);
 for(const s of read(CX+"ConsultationFee.tsx").matchAll(/\bw\("([^"]+)"\)/g))assert.ok(words.includes(JSON.stringify(s[1])+":"),s[1]);
 for(const s of desk.matchAll(/noFee[^\n]*/g))for(const m of s[0].matchAll(/\bw\("([^"]+)"\)/g))assert.ok(words.includes(JSON.stringify(m[1])+":"),m[1]);
});
test("shipped: a missing fee holds nobody; it is a setting of the hospital",()=>{
 const s=JSON.parse(read("registers/facility-settings.d/consultation-fee.json")).find(x=>x.key==="missing_consultation_fee_holds_patient");
 assert.equal(s.default,0);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java"),/"missing_consultation_fee_holds_patient"[\s\S]{0,400}?,0,0,1\)/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/triage/TriagePaymentClearance.java"),/cleared&&\([^\n]*FEE_NOT_CONFIGURED\.equals\(state\)/);
});
