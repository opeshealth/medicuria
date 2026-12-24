// Medication Review (5-pharmacy.html): when a decision still counts, and what the screen says after a cancellation.
// Run: node --test tests/pharmacy_review_state.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reviewClosed,reviewWaits} from "../apps/web/lib/pharmacy/review-state.ts";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const done={reviewDecision:"AUTHORIZE",reviewDecidedAt:"2026-12-24T10:00:00Z",updatedAt:"2026-12-24T09:00:00Z",latestDispenseAt:"2026-12-24T09:30:00Z",allergyAfterOrder:false,stopRequested:false};

test("a decision made after everything on the row counts",()=>assert.equal(reviewWaits(done),false));
test("an allergy recorded after the review waits again",()=>assert.equal(reviewWaits({...done,allergyAfterOrder:true}),true));
test("no decision, a stop, a new version and a second supply all wait",()=>{
 assert.equal(reviewWaits({...done,reviewDecision:null}),true);
 assert.equal(reviewWaits({...done,stopRequested:true}),true);
 assert.equal(reviewWaits({...done,updatedAt:"2026-12-24T10:05:00.5Z"}),true);
 assert.equal(reviewWaits({...done,latestDispenseAt:"2026-12-24T11:00:00Z"}),true);
});
test("the doctor's answer brings the question back to the pharmacist",()=>{
 assert.equal(reviewWaits({...done,reviewDecision:"ASK",questionStatus:"OPEN"}),false);
 assert.equal(reviewWaits({...done,reviewDecision:"ASK",questionStatus:"REPLIED"}),true);
});
test("an older service without the new time still answers",()=>assert.equal(reviewWaits({...done,latestDispenseAt:undefined}),false));
test("a cancelled prescription leaves the list, a stop to settle does not",()=>{
 assert.equal(reviewClosed({waiting:false,notSuppliedReason:"PHARMACY_CANCELLED"}),true);
 assert.equal(reviewClosed({waiting:true,notSuppliedReason:null}),false);
 assert.equal(reviewClosed({waiting:false,notSuppliedReason:"NO_MONEY",stopRequested:true}),false);
});
test("the page uses these rules and says whether the doctor was told",()=>{
 const page=read("components/pharmacy/drawn/PharmacyDrawnPages.tsx");
 assert.match(page,/reviewWaits\(r\)\?"Waiting":"Done"/);assert.match(page,/!reviewClosed\(r\)/);
 assert.match(page,/The doctor could not be told yet\. Call the doctor\./);
 for(const f of ["lib/pharmacy/not-supplied.ts","components/pharmacy/DoctorPharmacyQuestions.tsx"])assert.match(read(f),/PHARMACY_CANCELLED:\["[^"]+","[^"]+"\]/);
 assert.match(read("components/pharmacy/drawn/dispense.tsx"),/order_cancelled_by_pharmacy:\["/);
});
test("the patient's history is read for that patient, not from the hospital's cut list",()=>{
 const page=read("components/pharmacy/drawn/PharmacyDrawnPages.tsx"),part=page.slice(page.indexOf("function PatientHistory"),page.indexOf("function NoteForm"));
 assert.match(part,/"patients\/"\+patient\+"\/dispenses"/);assert.doesNotMatch(part,/slice\(/);
});
