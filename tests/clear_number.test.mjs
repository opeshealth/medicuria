/** A dose or a pharmacy quantity written like a thousand is asked again; a clear one, small doses above all, is left alone. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {askClearNumber} from "../apps/web/lib/clear-number.ts";

test("a number written as a thousand is asked again, in both languages",()=>{
 assert.equal(askClearNumber("1.000",false),"Did you mean 1000 or 1? Write it without a point.");
 assert.equal(askClearNumber("1.000",true),"Vouliez-vous dire 1000 ou 1 ? Écrivez-le sans point.");
 for(const x of ["1,000","2 500","2\u00a0500","2\u202f500","1,250","12.500","250.000"," 1.000 "])assert.ok(askClearNumber(x,false),x);
 assert.equal(askClearNumber("1,250",false),"Did you mean 1250 or 1.25? Write one of the two.");
});
test("small doses and whole numbers are never asked about",()=>{
 for(const x of ["0.125","0,125","0.5","2.5","1.25","12.5","1","1000","2500","0.050","1.0000","","abc",null,undefined])assert.equal(askClearNumber(x,false),null,String(x));
});
test("what the question offers is clear itself, three real decimals too",()=>{
 for(const x of ["1.000","1.250","1.125","2 500","100.500"]){
  const [,large,small]=/mean (\S+) or ([0-9.]*[0-9])/.exec(askClearNumber(x,false));
  assert.equal(askClearNumber(large,false),null,large);assert.equal(askClearNumber(small,false),null,small);
  assert.equal(Number(small),Number(x.replace(" ",".")),x);assert.equal(Number(large),1000*Number(small),x);
  assert.match(small,/^[0-9]{1,6}([.][0-9]{1,4})?$/,"the form takes it");
 }
});
test("every form that reads such a number asks before it sends",()=>{
 const src=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8");
 for(const [f,times] of [["consultation/ConsultationDrawers.tsx",4],["medication/MedicationWorkbench.tsx",2],["pharmacy/drawn/dispense.tsx",1],["pharmacy/drawn/SupplyForms.tsx",1],["pharmacy/drawn/PharmacyDrawnPages.tsx",3],
  ["pharmacy/PharmacyStockPages.tsx",2],["pharmacy/MedicineReferenceForms.tsx",1],["nursing/WardStockUse.tsx",1]])assert.equal(src(f).split("askClearNumber(").length-1,times,f);
});
