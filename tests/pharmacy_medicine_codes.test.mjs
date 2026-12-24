// A batch is found for a prescription by the codes the pharmacy service says name the same medicine; a shared code is never taken for one of them.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {batchCodes,isBatchOf,mayBeBatchOf,medicineKey} from "../apps/web/lib/pharmacy/medicine-codes.mjs";

const A="AAAAAAAA-0000-4000-8000-000000000001",B="BBBBBBBB-0000-4000-8000-000000000001";
test("an old batch saved with the product code belongs to the prescribed entry",()=>{
 const old={productCode:"SYN_A",medicineCodes:["SYN_A",A],medicineCandidates:[]},fresh={productCode:A,medicineCodes:[A,"SYN_A"],medicineCandidates:[]};
 assert.ok(isBatchOf(old,A));assert.ok(isBatchOf(old,A.toLowerCase()));assert.ok(!isBatchOf(old,B));
 assert.equal(medicineKey(old),medicineKey(fresh));
});
test("a code of two medicines is shown as unclear, never as a match",()=>{
 const shared={productCode:"SYN_X",medicineCodes:["SYN_X"],medicineCandidates:[A,B]};
 assert.ok(!isBatchOf(shared,A));assert.ok(mayBeBatchOf(shared,A));assert.ok(mayBeBatchOf(shared,B));
});
test("a service that sends no list keeps the saved code",()=>{
 assert.deepEqual(batchCodes({productCode:"syn_a"}),["SYN_A"]);assert.ok(!isBatchOf({},""));assert.ok(!mayBeBatchOf({productCode:"SYN_A"},A));
});
test("Register batch and Change medicine save the entry id, not the product code",()=>{
 const page=readFileSync(new URL("../apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx",import.meta.url),"utf8");
 assert.match(page,/med\.entries\.map\(o=><option key=\{o\.id\} value=\{o\.id\}>/);
 assert.match(page,/med\.entries\.map\(e=>\(\{code:e\.id,/);
});
