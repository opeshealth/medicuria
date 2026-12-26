// The database keeps four decimals (-7.0000). Staff read plain numbers: movements of a batch, stock alerts, and what one box holds.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {quantityWords} from "../apps/web/lib/pharmacy/quantity-words.mjs";
const read=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8");

test("a movement keeps its sign and its real decimals, and loses the empty zeros",()=>{
 assert.equal(quantityWords("-7.0000","UNIT","en"),"-7 units");
 assert.equal(quantityWords("100.0000","","fr"),"100");
 assert.equal(quantityWords("2.5000","","en"),"2.5");
 assert.equal(quantityWords("2.5000","","fr"),"2,5");
 assert.equal(quantityWords("0.0000","","en"),"0");
});
test("no page prints the number as the database sends it",()=>{
 const batch=read("pharmacy/PharmacyStockPages.tsx"),bench=read("pharmacy/PharmacyWorkbench.tsx"),home=read("dashboards/diagnostics/DiagnosticsDashboard.tsx"),stores=read("stock-office/StockDrawnPages.tsx");
 assert.match(batch,/quantityWords\(s\(l\.onHandDelta\)\|\|"0",unit,lang\)/);assert.match(batch,/quantityWords\(m\.quantity,unit,lang\)/);
 assert.match(bench,/quantityWords\(r\.onHandDelta,"",langOfT\(t\)\)/);
 assert.doesNotMatch(home,/units:show\(r\.(onHand|usableAvailable)\)/);
 assert.doesNotMatch(stores,/= \{str\(r\.packFactor\)\}|\$\{str\(stocked\?\.packFactor\)\}/);
});
