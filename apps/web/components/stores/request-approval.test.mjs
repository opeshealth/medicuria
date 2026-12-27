// Run: node --test apps/web/components/stores/request-approval.test.mjs
// Who may approve a department request, and who asked for it, as the store sees them.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8");
test("Approve is offered only to a person who holds the right; the others read whom it waits for",()=>{
 const page=read("./StockRequestRecord.tsx");
 assert.ok(page.includes('useCapabilities("operations",["m22:approve"])'));
 assert.ok(page.includes('may.phase!=="loading"&&mayApprove&&!own&&<><button'),"the own request is decided by another person, unless the hospital lets one person do both");
 assert.match(page,/!mayApprove&&<p[^\n]*stores supervisor[^\n]*|responsable du magasin/);
 assert.match(read("./StockRequestQueue.tsx"),/mayApprove\?/,"the row button follows the same right");
});
test("the store reads who asked from the staff directory, since the service sends no names",()=>{
 for(const f of ["./StockRequestRecord.tsx","./StockRequestQueue.tsx"])assert.ok(read(f).includes("useStaffDirectory()"),f);
});
