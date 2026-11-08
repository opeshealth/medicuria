import test from "node:test";
import assert from "node:assert/strict";
import * as m from "../apps/web/lib/m14/m14.ts";

test("EN and FR string tables have identical keys and no empty values", () => {
  const en = Object.keys(m.STRINGS.en).sort(), fr = Object.keys(m.STRINGS.fr).sort();
  assert.deepEqual(en, fr);
  for (const l of ["en", "fr"]) for (const [k, v] of Object.entries(m.STRINGS[l])) assert.ok(v.trim().length > 0, l + "." + k);
});
test("every screen declares required configuration and fails closed when status is unknown or zero", () => {
  assert.equal(m.SCREENS.length, 6);
  for (const s of m.SCREENS) {
    assert.ok(m.REQUIRES[s].length > 0);
    assert.deepEqual(m.missingConfig(s, null), m.REQUIRES[s]);
    assert.deepEqual(m.missingConfig(s, Object.fromEntries(m.REQUIRES[s].map(k => [k, 0]))), m.REQUIRES[s]);
    assert.deepEqual(m.missingConfig(s, Object.fromEntries(m.REQUIRES[s].map(k => [k, 2]))), []);
  }
});
test("error text is localised for gate codes and never echoes unknown internals unbounded", () => {
  assert.match(m.errorText("m14_room_conflict", "en"), /already booked/);
  assert.match(m.errorText("m14_room_conflict", "fr"), /deja reservee/);
  assert.ok(m.errorText("x".repeat(500), "en").length < 200);
});
test("errorKind maps 401/403 and capability codes", () => {
  assert.equal(m.errorKind(Object.assign(new Error("x"), { status: 401 })), "unauthenticated");
  assert.equal(m.errorKind(Object.assign(new Error("x"), { status: 403 })), "forbidden");
  assert.equal(m.errorKind(new Error("capability_denied")), "forbidden");
  assert.equal(m.errorKind(new Error("boom")), "other");
});
test("checklist items come only from ACTIVE configuration and pending excludes answered ones", () => {
  const cfg = [
    { kind: "CHECKLIST_ITEM", code: "B", phase: "SIGN_IN", labelEn: "b", labelFr: "b", requiresLaterality: false, status: "ACTIVE" },
    { kind: "CHECKLIST_ITEM", code: "A", phase: "SIGN_IN", labelEn: "a", labelFr: "a", requiresLaterality: false, status: "ACTIVE" },
    { kind: "CHECKLIST_ITEM", code: "D", phase: "SIGN_IN", labelEn: "d", labelFr: "d", requiresLaterality: false, status: "DRAFT" },
    { kind: "CHECKLIST_ITEM", code: "T", phase: "TIME_OUT", labelEn: "t", labelFr: "t", requiresLaterality: false, status: "ACTIVE" },
  ];
  assert.deepEqual(m.itemsForPhase(cfg, "SIGN_IN").map(c => c.code), ["A", "B"]);
  assert.deepEqual(m.pendingItems(cfg, [{ phase: "SIGN_IN", itemCode: "A" }], "SIGN_IN").map(c => c.code), ["B"]);
  assert.deepEqual(m.itemsForPhase([], "SIGN_OUT"), []);
});
test("booking input validation", () => {
  const ok = { patientRef: "ext-1", procedureCode: "P", laterality: "LEFT", surgeonId: "11111111-1111-4111-8111-111111111111", priority: "ELECTIVE" };
  assert.equal(m.validBookingInput(ok), true);
  assert.equal(m.validBookingInput({ ...ok, surgeonId: "nope" }), false);
  assert.equal(m.validBookingInput({ ...ok, laterality: "UP" }), false);
  assert.equal(m.validBookingInput({ ...ok, patientRef: " " }), false);
  assert.equal(m.validBookingInput({ ...ok, procedureCode: "" }), false);
});
test("toInstant and fill", () => {
  assert.equal(m.toInstant(""), null);
  assert.equal(m.toInstant("garbage"), null);
  assert.match(m.toInstant("2030-01-01T10:00"), /^2030-01-01T/);
  assert.equal(m.fill("a {x} b", { x: "1" }), "a 1 b");
});
