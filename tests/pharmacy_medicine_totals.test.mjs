// The reorder level belongs to the medicine: one empty batch is not a shortage while others are full.
// Run: node --test tests/pharmacy_medicine_totals.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {withMedicineTotals} from "../apps/web/lib/pharmacy/medicine-totals.ts";
const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
const b=(available,x={})=>({productCode:"M1",status:"ACTIVE",expiryDate:"2028-01-31",available,...x});

test("batches of one medicine share one total; what cannot be given does not count",()=>{
 const rows=withMedicineTotals([b("0"),b("40"),b("30",{status:"QUARANTINED"}),b("20",{expiryDate:"2026-12-24"}),b("7",{productCode:"M2"})],"2026-12-24");
 assert.deepEqual(rows.map(r=>r.medicineAvailable),[40,40,40,40,7]);
});
test("two saved codes of the same medicine are one medicine; tablets and boxes are never added together",()=>{
 const rows=withMedicineTotals([b("5",{productCode:"A",medicineCodes:["ID"]}),b("6",{productCode:"B",medicineCodes:["ID"],expiryDate:"2026-12-25"}),b("40",{productCode:"A",medicineCodes:["ID"],unit:"TABLET"})],"2026-12-24");
 assert.deepEqual(rows.map(r=>r.medicineAvailable),[11,11,40]);
});
test("the stock state, the lists and the restock paper use the medicine's total",()=>{
 assert.match(read("pharmacy/drawn/data.ts"),/medicineAvailable/);assert.match(read("pharmacy/drawn/prints-data.ts"),/withMedicineTotals\(d\.stock/);
 assert.match(read("pharmacy/drawn/PharmacyDrawnPages.tsx"),/withMedicineTotals\(/);
});
test("a movement names the batch and its place; papers carry the hospital's day",()=>{
 const page=read("pharmacy/drawn/PharmacyDrawnPages.tsx"),form=page.slice(page.indexOf("export function MoveForm"),page.indexOf("function useUnits"));
 assert.match(form,/x\.batchId\)\.toLowerCase\(\)\+"\|"\+s\(x\.locationCode\)===batch/);
 for(const f of ["PharmacyDrawnPages.tsx","dispense.tsx"])assert.doesNotMatch(read("pharmacy/drawn/"+f),/new Date\(\)\.toISOString\(\)\.slice\(0,10\)/,f);
});
