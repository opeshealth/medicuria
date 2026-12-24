/**
 * A repeated triage by the nurse: where the patient goes next is stored before the second look is completed.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {againSteps} from "./carry-out.mjs";

test("repeat triage without Send to keeps the earlier steps", () => {
 assert.deepEqual(againSteps("t","r").map(s=>s.action),["REASSESSMENT_REQUESTED","REASSESSMENT_STARTED","REASSESSMENT_DOCUMENTED","REASSESSMENT_COMPLETED"]);
});
test("Send to is stored before the reassessment completes", () => {
 const id="0b9a3c1e-1111-4222-8333-444455556666";
 const steps=againSteps("t","r",[],id);
 assert.deepEqual(steps.map(s=>s.action),["REASSESSMENT_REQUESTED","REASSESSMENT_STARTED","REASSESSMENT_DOCUMENTED","REASSESSMENT_SEND_TO","REASSESSMENT_COMPLETED"]);
 assert.deepEqual(steps[3].extra,{text:id});
});
