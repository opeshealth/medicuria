// "Prescribe" is one action: the draft is authorised straight away, with the service's own safety checks deciding.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sendToPharmacy, notSentText, INTERACTION_ACK } from "../apps/web/lib/medication/send-to-pharmacy.mjs";

const ok = (data) => ({ ok: true, status: 200, data }), no = (status, error) => ({ ok: false, status, error });
const fake = (answers) => { const calls = []; return { calls, call: async (method, route, body) => { calls.push({ method, route, body }); const a = answers[route.split("/")[0]]; return typeof a === "function" ? a(body) : a; } }; };
const draft = ok({ status: "DRAFT", version: 1, currentRevision: 7 });

test("a clean order is authorised with the version and revision the prescriber just saw", async () => {
  const f = fake({ detail: draft, interactionScreen: ok({ blocked: false, overrideRequired: false, acknowledgementRequired: false }), authorize: ok({}) });
  assert.deepEqual(await sendToPharmacy(f.call, "o1", "c1"), { sent: true });
  assert.deepEqual(f.calls.at(-1), { method: "POST", route: "authorize/o1", body: { commandId: "c1", ifVersion: 1, basisRevision: 7 } });
});

test("with no approved interaction list the acknowledgement the service asks for is sent, and only then", async () => {
  const f = fake({ detail: draft, interactionScreen: ok({ acknowledgementRequired: true }), authorize: ok({}) });
  await sendToPharmacy(f.call, "o1", "c1");
  assert.equal(f.calls.at(-1).body.interactionAcknowledgement, INTERACTION_ACK);
  assert.equal(INTERACTION_ACK, readFileSync("apps/web/components/medication/InteractionPanel.tsx", "utf8").match(/export const INTERACTION_ACK="([A-Z_]+)"/)[1]);
});

test("a blocked interaction or one that needs a reason is never authorised from here", async () => {
  for (const [screen, reason] of [[{ blocked: true }, "interaction_blocked"], [{ overrideRequired: true }, "interaction_override"]]) {
    const f = fake({ detail: draft, interactionScreen: ok(screen), authorize: ok({}) });
    assert.deepEqual(await sendToPharmacy(f.call, "o1", "c1"), { sent: false, reason });
    assert.ok(!f.calls.some((c) => c.route.startsWith("authorize")));
  }
});

test("the allergy list the prescriber read is named, and left out when there was none", async () => {
  const digest = "a".repeat(64), f = fake({ detail: draft, interactionScreen: ok({}), authorize: ok({}) });
  await sendToPharmacy(f.call, "o1", "c1", digest);
  assert.equal(f.calls.at(-1).body.allergiesReadDigest, digest);
  await sendToPharmacy(f.call, "o1", "c1");
  assert.ok(!("allergiesReadDigest" in f.calls.at(-1).body), "nothing is confirmed on the prescriber's behalf");
  for (const reason of ["allergies_not_acknowledged", "allergies_changed"]) assert.deepEqual(await sendToPharmacy(fake({ detail: draft, interactionScreen: ok({}), authorize: no(409, reason) }).call, "o1", "c1"), { sent: false, reason });
});

test("the service's refusal is passed on and the order stays a draft", async () => {
  for (const [answer, reason] of [[no(403, "forbidden"), "not_permitted"], [no(409, "independent_check_required"), "independent_check_required"], [no(409, "review_required"), "review_required"], [no(0, ""), "unavailable"]]) {
    const f = fake({ detail: draft, interactionScreen: ok({}), authorize: answer });
    assert.deepEqual(await sendToPharmacy(f.call, "o1", "c1"), { sent: false, reason });
  }
  assert.deepEqual(await sendToPharmacy(fake({ detail: no(404, "not_found") }).call, "o1", "c1"), { sent: false, reason: "not_found" });
  assert.deepEqual(await sendToPharmacy(fake({ detail: ok({ status: "DRAFT" }) }).call, "o1", "c1"), { sent: false, reason: "unavailable" });
  assert.deepEqual(await sendToPharmacy(fake({ detail: ok({ status: "AUTHORIZED" }) }).call, "o1", "c1"), { sent: true });
});

test("every reason has plain words in both languages", () => {
  for (const r of ["not_permitted", "interaction_blocked", "interaction_override", "independent_check_required", "review_required", "rule_rejected", "allergies_not_acknowledged", "allergies_changed", "safety_inputs_incomplete", "anything_else"])
    for (const fr of [false, true]) { const t = notSentText(r, fr); assert.ok(t.length > 30 && !/[_{}]/.test(t), r); }
  assert.notEqual(notSentText("review_required", false), notSentText("review_required", true));
});

test("the consultation drawer sends the dispense quantity and calls the one-action send", () => {
  const ui = readFileSync("apps/web/components/consultation/ConsultationDrawers.tsx", "utf8");
  assert.match(ui, /dispenseQuantity/);
  assert.match(ui, /sendToPharmacy\(medicationCall,o\.value\.orderId,/);
  assert.match(ui, /notSentText\(/);
  assert.doesNotMatch(ui, /Record prescription/);
});
