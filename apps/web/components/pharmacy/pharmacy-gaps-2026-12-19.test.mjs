// Pharmacy drawn gaps closed 19 Dec (drawing 5-pharmacy.html): batch cost and margin, Ask the administrator, Retire the interaction list.
// Run: node --test apps/web/components/pharmacy/pharmacy-gaps-2026-12-19.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isAllowed as billingAllowed,safeQuery} from "../../lib/billing-and-cashier/proxy-policy.ts";
import {PHARMACY_UPSTREAM_BASE} from "../../lib/pharmacy/proxy-policy.ts";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("the billing proxy lets the batch cost read through, read only, with its two query keys",()=>{
 assert.equal(billingAllowed("GET","batch-cost"),true);
 assert.equal(billingAllowed("POST","batch-cost"),false);
 assert.ok(safeQuery(new URLSearchParams({batch:"AX-1180",product:"AMX500"})));
 assert.equal(safeQuery(new URLSearchParams({batch:"AX-1180",other:"x"})),null);
});
test("the batch page and the Price tabs read cost from the server and never show a sample value",()=>{
 const lib=read("../../lib/pharmacy/batch-cost.ts");
 assert.match(lib,/call<BatchCost>\("GET","batch-cost"/);
 assert.doesNotMatch(lib,/currency==="[A-Z]{3}"/);
 const stock=read("./PharmacyStockPages.tsx");
 assert.match(stock,/useBatchCost\(/);
 assert.match(stock,/batchNo=\{s\(batch\.batchNo\)\} productCode=\{s\(batch\.productCode\)\}/);
 const p360=read("./drawn/Pharmacy360.tsx");
 assert.match(p360,/readBatchCost\(n,productCode\)/);
});
test("Ask the administrator posts admin-requests through the pharmacy proxy",()=>{
 assert.equal(PHARMACY_UPSTREAM_BASE,"/api/v1/pharmacy/");
 const policy=read("../../lib/pharmacy/proxy-policy.ts");
 assert.equal((policy.match(/\^admin-requests\$/g)||[]).length,2);
 const pages=read("./drawn/PharmacyDrawnPages.tsx");
 assert.match(pages,/post\("admin-requests",\{staffRef:who\.toLowerCase\(\),changeAsked:what\.trim\(\)\}\)/);
 assert.match(pages,/Ask the administrator for a change/);
});
test("retiring the interaction list asks first and shows the drawn warning",()=>{
 const pages=read("./drawn/PharmacyDrawnPages.tsx");
 assert.match(pages,/Retire the interaction list/);
 assert.match(pages,/Screening will answer Not configured until a new list is approved\./);
});

test("the batch page compares what procurement accepted with what the pharmacy took in",()=>{
 const stock=read("./PharmacyStockPages.tsx");
 assert.match(stock,/quantityAccepted/);assert.match(stock,/deliveryGap!==0&&<Note/);
 assert.match(stock,/sameUnit&&!wait\.some/,"different units and a receipt still waiting are not called a difference");
 assert.match(read("../../../../services/operations-core/src/main/java/org/medicuria/operations/billing/PharmacyBatchCostService.java"),/quantityAccepted/);
});
