// "Prescribe" is one action: the draft is authorised straight away, with the service's own safety checks deciding.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { otherUnitAsked } from "../apps/web/lib/pharmacy/selling-unit.mjs";
import { sendToPharmacy, notSentText, dispenseUnitNeeded, INTERACTION_ACK } from "../apps/web/lib/medication/send-to-pharmacy.mjs";

const ok = (data) => ({ ok: true, status: 200, data }), no = (status, error) => ({ ok: false, status, error });
const fake = (answers) => { const calls = []; return { calls, call: async (method, route, body) => { calls.push({ method, route, body }); const a = answers[route.split("/")[0]]; return typeof a === "function" ? a(body) : a; } }; };
const draft = ok({ status: "DRAFT", version: 1, currentRevision: 7 });

test("a clean order is authorised with the version and revision the prescriber just saw", async () => {
  const f = fake({ detail: draft, interactionScreen: ok({ blocked: false, overrideRequired: false, acknowledgementRequired: false }), authorize: ok({}) });
  assert.deepEqual(await sendToPharmacy(f.call, "o1", "c1"), { sent: true });
  assert.deepEqual(f.calls.at(-1), { method: "POST", route: "authorize/o1", body: { commandId: "c1", ifVersion: 1, basisRevision: 7 } });
});

test("with no approved interaction list the acknowledgement is sent when the prescriber ticked it", async () => {
  const f = fake({ detail: draft, interactionScreen: ok({ acknowledgementRequired: true }), authorize: ok({}) });
  await sendToPharmacy(f.call, "o1", "c1", undefined, true);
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

test("a dose measured in mg or ml never becomes the unit the pharmacy hands over", () => {
  // The pharmacy counts boxes, tablets and bottles: "20 mg to dispense" matches no stock and could not be reserved.
  for (const dose of ["MG", "mg", "G", "MCG", "ML", "IU", "TABLET", "CAPSULE"]) assert.equal(dispenseUnitNeeded(dose, ""), true, dose);
  for (const [dose, chosen] of [["MG", "UNIT"], ["ML", "ML"], ["UNIT", ""], ["TABLET", "UNIT"], ["", ""]]) assert.equal(dispenseUnitNeeded(dose, chosen), false, dose + "/" + chosen);
  const ui = readFileSync("apps/web/components/consultation/ConsultationDrawers.tsx", "utf8");
  assert.match(ui, /if\(dispenseUnitNeeded\(rx\.unitCode,rx\.qtyUnit\)\)\{/);
});

test("the quantity to hand over is counted as the medicine is sold, and another unit is said", () => {
  assert.equal(otherUnitAsked("UNIT", "pack B/25", "en"), ""); assert.equal(otherUnitAsked("", "pack B/25", "en"), "");
  assert.match(otherUnitAsked("TABLET", "pack B/25", "en"), /as it is sold \(sold per box of 25\)/); assert.match(otherUnitAsked("TABLET", "", "fr"), /tel qu’il est vendu\. Dans/);
  assert.match(readFileSync("apps/web/components/consultation/ConsultationDrawers.tsx", "utf8"), /id="cvw-rx-n" lang=\{locale\} preset=\{PACK_UNIT\}/);
  const picker = readFileSync("apps/web/components/medication/TerminologyPicker.tsx", "utf8");
  // Changed 28 December 2026 (launch test D5): the field may be given several codes for one unit ("MG", "mg"), so the value is looked up in the
  // published list whatever its capitals. The two rules are the same: only into an empty field, only a value the published list holds.
  assert.match(picker, /presetCode=preset&&!code\?held\(/, "a unit a person chose is never replaced");
  assert.match(picker, /const ready=quiet&&concepts\?\.kind==="ok"&&concepts\.systemUri===own\?\.systemUri\?concepts\.items:null;/, "only the one published list that fits");
  assert.match(picker, /const c=ready\?\.find\(x=>x\.code\.toUpperCase\(\)===want\.toUpperCase\(\)\);if\(c\)return c\.code;/, "only a published value, written as the list writes it");
});

test("a hospital that is not set up yet is named as the reason, never a passing failure", () => {
  const passing = notSentText("unavailable", false);
  for (const r of ["rule_package_unconfigured", "rule_evaluator_unconfigured", "safety_registry_unconfigured"])
    for (const fr of [false, true]) { const t = notSentText(r, fr); assert.notEqual(t, notSentText("unavailable", fr), r); assert.match(t, fr ? /pharmacien/ : /pharmacist/); assert.ok(!/[_{}]/.test(t)); }
  assert.match(passing, /just now/);
  // A patient registered today has no allergy answer yet: the words say what to do and where.
  assert.match(notSentText("safety_inputs_incomplete", false), /Allergies/);
  assert.match(notSentText("safety_inputs_incomplete", true), /Allergies/);
});

test("a refused admission, bed or discharge step says what is missing, not 'try again'", () => {
  // adt-commands answers every clash as state_conflict; without its own words the doctor was told only to try again.
  const words = readFileSync("apps/web/components/dashboards/doctor/drawn/encounter-commands.ts", "utf8");
  assert.match(words, /case "conflict":case "state_conflict":[^\n]*return conflict;/);
  const board = readFileSync("apps/web/components/beds/BedBoard.tsx", "utf8");
  for (const code of ["bed_not_clean", "ward_privilege_required", "consent_required", "bed_not_proposed", "admission_not_approved"])
    assert.match(board, new RegExp(` ${code}:\\{en:"[^"]{30,}",fr:"[^"]{30,}"\\}`), code);
  assert.match(board, /BED_REFUSED\[r\.error\]\?\.\[lang\]\?\?serverMessage\(r\.error,lang\)/);
});

test("a safety rule or an interaction that needs a reason names the hospital's list; only a listed reason is sent", async () => {
  const screen = (x) => ok({ ruleOverrideReasonCodes: ["TOLERATED_BEFORE"], ...x }), refuse = (b) => (b.overrideReasonCode ? ok({}) : no(409, "review_required"));
  const f = fake({ detail: draft, interactionScreen: screen(), authorize: refuse });
  for (const ruleReason of ["", "MADE_UP"]) assert.deepEqual(await sendToPharmacy(f.call, "o1", "c1", undefined, false, { ruleReason }), { sent: false, reason: "rule_reason_needed", reasons: ["TOLERATED_BEFORE"] });
  assert.ok(!f.calls.some((c) => c.body?.overrideReasonCode));
  assert.deepEqual(await sendToPharmacy(f.call, "o1", "c1", undefined, false, { ruleReason: "TOLERATED_BEFORE" }), { sent: true });
  const ix = fake({ detail: draft, interactionScreen: screen({ overrideRequired: true, overrideReasonCodes: ["MONITORED"] }), authorize: ok({}) });
  assert.deepEqual(await sendToPharmacy(ix.call, "o1", "c1"), { sent: false, reason: "interaction_override", reasons: ["MONITORED"] });
  assert.deepEqual(await sendToPharmacy(ix.call, "o1", "c1", undefined, false, { interactionReason: "MONITORED" }), { sent: true });
  assert.equal(ix.calls.at(-1).body.interactionOverrideReasonCode, "MONITORED");
  for (const s of [{ ruleOverrideReasonCodes: [] }, { overrideRequired: true, overrideReasonCodes: [] }]) assert.deepEqual(await sendToPharmacy(fake({ detail: draft, interactionScreen: screen(s), authorize: refuse }).call, "o1", "c1"), { sent: false, reason: "reason_list_empty" });
  assert.equal((await sendToPharmacy(fake({ detail: draft, interactionScreen: screen({ blocked: true }), authorize: ok({}) }).call, "o1", "c1", undefined, false, { ruleReason: "TOLERATED_BEFORE" })).reason, "interaction_blocked", "a stop without a way through stays a stop");
  for (const r of ["rule_reason_needed", "reason_list_empty", "reason_not_permitted", "override_not_permitted"]) for (const fr of [false, true]) assert.notEqual(notSentText(r, fr), notSentText("unavailable", fr), r);
});
