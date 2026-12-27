// Run: node --test apps/web/components/stock-office/stock-words.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {batchKey,batchValues,codeWord,dueDay,invoiceChips,piecesOnShelf,transferNumber} from "./stock-words.ts";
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
test("batches: held, recalled and just received ones are listed whatever their expiry date",async()=>{
 const {shelfBatches,batchChips}=await import("./stock-words.ts");
 const b=(lot,more={})=>({itemId:"i",lot,bin:"A1",title:"Gloves",onShelf:7,held:0,expiryDate:"2028-06-30",...more});
 const got=shelfBatches([b("NEW"),b("REC",{held:7}),b("QUA",{held:3}),b("OLD",{expiryDate:"2026-12-20"}),b("SOON",{expiryDate:"2027-01-10"}),b("NONE",{expiryDate:null}),b("EMPTY",{onShelf:0})],
  [{itemId:"i",lot:"REC",bin:"A1",recalled:true},{itemId:"i",lot:"QUA",bin:"A1",recalled:false}],
  [{itemId:"i",lot:"OLD",bin:"A1",status:"EXPIRED",daysToExpiry:-6,unitCostMinor:5},{itemId:"i",lot:"SOON",bin:"A1",status:"EXPIRING",daysToExpiry:15}],"2026-12-26");
 const row=l=>got.find(r=>r.lot===l);
 assert.equal(row("EMPTY"),undefined,"an empty batch is not on the shelf");assert.equal(got.length,6);
 assert.deepEqual([row("NEW").status,row("NEW").hold,row("NEW").onHand,row("NEW").daysToExpiry],["AVAILABLE","",7,552]);
 assert.equal(row("REC").hold,"RECALLED");assert.equal(row("QUA").hold,"QUARANTINE");assert.equal(row("OLD").unitCostMinor,5);assert.equal(row("NONE").daysToExpiry,null);
 // Chips: 1 expired, 2 expiring, 3 quarantine, 4 recalled, 5 available. A batch held only in part is still usable for the rest.
 assert.deepEqual(["NEW","REC","QUA","OLD","SOON"].map(l=>batchChips(row(l))),[[5],[4],[3,5],[1],[2,5]]);
});
test("invoices: a difference is under Does not match, and a matched one is not offered to be matched again",()=>{
 // The match of the drawn form sends no invoiceMinor: a matched invoice is matched all the same.
 assert.deepEqual(invoiceChips({matchstate:"MATCHED",invoiceMinor:null,acceptedMinor:5000}),[2]);
 assert.deepEqual(invoiceChips({matchstate:"DIFFERENCE"}),[3]);assert.deepEqual(invoiceChips({matchState:"WAITING"}),[1]);
 assert.match(file("./StockDrawnPages.tsx"),/matched \? \["match"\]/);
 assert.match(file("./StockDrawnForms.tsx"),/already_matched:\["This invoice is already matched/);
});
