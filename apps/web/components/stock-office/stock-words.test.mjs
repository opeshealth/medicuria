// Run: node --test apps/web/components/stock-office/stock-words.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {batchKey,batchValues,codeWord,dueDay,piecesOnShelf,transferNumber} from "./stock-words.ts";
const file=name=>readFileSync(new URL(name,import.meta.url),"utf8");
const java=name=>readFileSync(new URL("../../../../services/operations-core/src/main/java/org/medicuria/operations/"+name,import.meta.url),"utf8");

test("codes are read as words in both languages, and an unknown one is never hidden",()=>{
 assert.equal(codeWord("SUPPLIER_DRAFT","en"),"Waiting for approval");
 assert.equal(codeWord("SUPPLIER_DRAFT","fr"),"En attente d’approbation");
 assert.equal(codeWord("TRANSFER_OUT","fr"),"Transfert, départ");
 assert.equal(codeWord("SOME_NEW_STATE","en"),"Some new state");
 assert.equal(codeWord("Clinique du Lac","fr"),"Clinique du Lac");
 assert.equal(codeWord("A1","en"),"A1");
 for(const v of ["",null,undefined])assert.equal(codeWord(v,"en"),"—");
});
test("the delivery date of an order is read under the name the service gives it",()=>{
 assert.equal(dueDay({dueDeliveryOn:"2027-01-04"}),"2027-01-04");
 assert.equal(dueDay({dueDeliveryOn:null}),"");
 assert.ok(/dueDeliveryOn/.test(java("ProcurementOfficeService.java")));
});
test("a picked batch gives its item, bin and batch number",()=>{
 const key=batchKey({itemId:"i1",bin:"A1",lot:"L-1"});
 assert.equal(key,"i1|A1|L-1");
 assert.deepEqual(batchValues("i1|A1|L|2"),{itemId:"i1",bin:"A1",lot:"L|2"});
 assert.equal(batchKey({itemId:"i1",lot:"L-1"}),"");
});
test("a transfer gets its number, and packs are told in pieces",()=>{
 assert.equal(transferNumber("2026-12-25","ab12cd34-0000-4000-8000-000000000000"),"TR-261225-AB12");
 assert.equal(piecesOnShelf("3","100",true),300);
 assert.equal(piecesOnShelf("3","100",false),null);
 assert.equal(piecesOnShelf("","100",true),null);
 assert.equal(piecesOnShelf("3",null,true),null);
});
test("a disposal records the method that was chosen, never another one in silence",()=>{
 const pages=file("./StockDrawnPages.tsx");
 assert.ok(!/v\.method \|\| "OTHER"/.test(pages));
 assert.ok(!/v\.result \|\| "PASS"/.test(pages));
});
test("no stock page shows a piece of an internal number",()=>{
 assert.ok(!/\.slice\(0, ?8\)/.test(file("./StockDrawnPages.tsx")));
 assert.ok(!/\.slice\(0, ?8\)/.test(file("./StockDetailPages.tsx")));
});
test("the services name their columns as the pages read them",()=>{
 assert.ok(/AS \\"onHand\\""\r?\n\s*\+ " FROM medicuria_operations\.items i WHERE i\.cell_id=\? AND i\.facility_id=\? AND i\.module_id='M22'/.test(java("StockOfficeService.java")));
 const buying=java("ProcurementOfficeService.java");
 assert.ok(/i\.fields->>'description' AS reason/.test(buying));
 assert.ok(/AS lines,min\(q\.amount_minor\) AS \\"lowestMinor\\"/.test(buying));
 assert.ok(/AS title FROM \(SELECT NULL::text AS \\"movementId\\"/.test(java("StockControlService.java")));
});
