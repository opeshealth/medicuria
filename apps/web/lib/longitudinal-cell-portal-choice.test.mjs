// V1140: the encounter summary may carry openedAgainstPortalChoice (true, false or null); any other value is refused.
import test from "node:test";
import assert from "node:assert/strict";
import {validateLongitudinalSource} from "./longitudinal-cell.mjs";

const enc = "6f1c3b0a-8d2e-4c5a-9b7e-1a2b3c4d5e6f";
const base = {encounterId: enc, revision: 3, stage: "ACTIVE", onLeave: false, notes: 1, observations: 2, auditHead: "a".repeat(64),
 admissionRequested: false, admissionApproved: false, bedProposed: false, transferRequested: false, transferAccepted: false,
 transferDestination: null, recordedTransferWard: null};
const ok = b => validateLongitudinalSource("summary", b, {}, {encounterId: enc});

test("summary without and with the portal flag is valid", () => {
 assert.ok(ok(base));
 for (const v of [true, false, null]) assert.ok(ok({...base, openedAgainstPortalChoice: v}));
});
test("a portal flag that is not true, false or null is refused", () => {
 assert.ok(!ok({...base, openedAgainstPortalChoice: "yes"}));
});
