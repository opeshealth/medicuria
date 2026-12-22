// Medicine and prescription pages: the link from a prescription to its formulary entry, the pharmacy stock shown for a medicine,
// and the next steps a prescription offers. Run from the repository root: node --test tests/medicine_prescription_detail.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {addDecimals,formularyEntryOf,prescriptionSteps,stockForProduct,usableBatch} from "../apps/web/components/record-detail/medicine-links.mjs";
import {RECORD_PAGES,recordPath} from "../apps/web/components/record-detail/detail-routes.mjs";

const ID="0f8fad5b-d9cb-469f-a165-70867728950e";
const read=p=>readFileSync(p,"utf8");

test("a prescription's medicine reference names its formulary entry and version",()=>{
 assert.deepEqual(formularyEntryOf("urn:medicuria:m30:formulary-entry/"+ID.toUpperCase()+"/_version/3"),{id:ID,version:3});
 for(const bad of [null,undefined,42,"","urn:medicuria:m30:formulary-entry/"+ID,"urn:medicuria:m30:formulary-entry/x/_version/1",
  "urn:medicuria:m30:formulary-entry/"+ID+"/_version/0","https://evil/"+ID+"/_version/1","urn:medicuria:m30:formulary-entry/"+ID+"/_version/1/../x"])
  assert.equal(formularyEntryOf(bad),null,String(bad));
});

test("quantities are added exactly, as decimal strings",()=>{
 assert.equal(addDecimals(["0.1","0.2"]),"0.3");
 assert.equal(addDecimals(["500.0000","20"]),"520");
 assert.equal(addDecimals([1.5,"2.25"]),"3.75");
 assert.equal(addDecimals(["abc",null,"4"]),"4");
 assert.equal(addDecimals([]),"0");
 assert.equal(addDecimals(["-1.5","1"]),"-0.5");
});

test("stock for a medicine: matched on its code, soonest expiry first, only usable batches counted",()=>{
 const rows=[
  {batchId:"a",productCode:"AMOX500",batchNo:"B2",expiryDate:"2027-06-01",unit:"tab",status:"ACTIVE",available:"100"},
  {batchId:"b",productCode:"AMOX500",batchNo:"B1",expiryDate:"2027-01-01",unit:"tab",status:"ACTIVE",available:"20.5"},
  {batchId:"c",productCode:"AMOX500",batchNo:"B3",expiryDate:"2027-02-01",unit:"tab",status:"QUARANTINED",available:"999"},
  {batchId:"d",productCode:"AMOX500",batchNo:"B0",expiryDate:"2026-01-01",unit:"tab",status:"ACTIVE",available:"50"},
  {batchId:"e",productCode:"AMOX500",batchNo:"B4",expiryDate:"2027-03-01",unit:"tab",status:"ACTIVE",available:null},
  {batchId:"f",productCode:"PARA500",batchNo:"P1",expiryDate:"2027-01-01",unit:"tab",status:"ACTIVE",available:"7"},
 ];
 const found=stockForProduct(rows,"amox500","2026-12-09");
 assert.deepEqual(found.batches.map(b=>b.batchId),["d","b","c","e","a"]);
 assert.deepEqual(found.totals,[{unit:"tab",available:"120.5"}]);
 assert.deepEqual(stockForProduct(rows,"",""),{batches:[],totals:[]});
 assert.deepEqual(stockForProduct(null,"AMOX500"),{batches:[],totals:[]});
 assert.equal(usableBatch({status:"RECALLED",expiryDate:"2030-01-01"},"2026-12-09"),false);
 // The pharmacy service reserves and hands over only while the expiry is after today (DispenseService).
 assert.equal(usableBatch({status:"ACTIVE",expiryDate:"2026-12-09"},"2026-12-09"),false);
 assert.equal(usableBatch({status:"ACTIVE",expiryDate:"2026-12-10"},"2026-12-09"),true);
});

test("a prescription offers only the steps its status allows and the role menu offers",()=>{
 const paths={review:"/r",dispense:"/d",change:"/c"};
 assert.deepEqual(prescriptionSteps("DRAFT",paths),["review"]);
 assert.deepEqual(prescriptionSteps("AUTHORIZED",paths),["dispense","change"]);
 assert.deepEqual(prescriptionSteps("HELD",paths),["change"]);
 for(const done of ["COMPLETED","DISCONTINUED","CANCELLED","",null])assert.deepEqual(prescriptionSteps(done,paths),[]);
 assert.deepEqual(prescriptionSteps("AUTHORIZED",paths,["/c","/elsewhere"]),["change"]);
});

test("the medicine page sits at a readable address and the pages link to each other",()=>{
 assert.equal(recordPath("medicine",ID),"/workforce/prescriptions/medicines/"+ID);
 assert.deepEqual(RECORD_PAGES.medicine.modules,["M08","M13","M30"]);
 const prescription=read("apps/web/components/record-detail/PrescriptionDetail.tsx");
 assert.match(prescription,/recordPath\("medicine",/);
 assert.match(prescription,/formularyEntryOf\(/);
 const medicine=read("apps/web/components/record-detail/MedicineDetail.tsx");
 assert.match(medicine,/"\/api\/content\/proxy\/formulary\/"/);
 assert.match(medicine,/"\/api\/pharmacy\/proxy\/stock"/);
 assert.match(medicine,/recordPath\("medicine",/);
 // Institutional drug reference data is never deleted: the page offers no delete, withdraw or retire action.
 assert.doesNotMatch(medicine,/method:"(POST|DELETE)"|Trash2?|onDelete|\/(delete|withdraw|retire)/);
 assert.match(read("apps/web/components/content/Formulary.tsx"),/recordPath\("medicine",/);
 assert.match(read("apps/web/components/pharmacy/PharmacyWorkbench.tsx"),/recordPath\("prescription",/);
 const guard=read("apps/web/components/record-detail/guard.ts");
 assert.match(guard,/modules/);
});

test("an expiry date is shown in the hospital's date format, without a time",async()=>{
 const {showDay}=await import("../apps/web/components/record-detail/medicine-links.mjs");
 assert.equal(showDay("2027-03-04","DD/MM/YYYY"),"04/03/2027");
 assert.equal(showDay("2027-03-04","MM/DD/YYYY"),"03/04/2027");
 assert.equal(showDay("2027-03-04","YYYY-MM-DD"),"2027-03-04");
 assert.equal(showDay("2027-03-04"),"04/03/2027");
 assert.equal(showDay(null,"DD/MM/YYYY"),"");
});
