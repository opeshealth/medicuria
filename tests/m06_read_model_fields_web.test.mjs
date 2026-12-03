import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateLongitudinalSource } from "../apps/web/lib/longitudinal-cell.mjs";

// Static checks on the additive M06 read-model fields. Synthetic identifiers only.
const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222";
const row = { id: a, code: "c", value: "1", unit: "u", measuredAt: "2026-11-05T14:00:00Z", status: "CAPTURED", replaces: null, sourceType: "UNTYPED", interpretation: "NOT_EVALUATED" };
const line = { ...row, verifier: null, device: null };
const page = (x) => ({ observations: [x], nextCursor: null });
const timeline = (x) => validateLongitudinalSource("observations", page(x), { code: "c", limit: 50 }, {});
const lineage = (x) => validateLongitudinalSource("lineage", { lineage: [x] }, {}, { memberId: a });
const workspace = readFileSync(new URL("../apps/web/app/workforce/clinical/LongitudinalReadWorkspace.tsx", import.meta.url), "utf8");

test("timeline rows must carry exactly the additive fields and a known source type", () => {
  assert.equal(timeline(row), true);
  assert.equal(timeline({ ...row, replaces: b, sourceType: "DEVICE_VERIFIED" }), true);
  const { interpretation, ...noAnswer } = row;
  assert.equal(timeline(noAnswer), false, "a value without a stated interpretation is refused, not shown as normal");
  assert.equal(timeline({ ...row, interpretation: "NORMAL" }), false);
  const { sourceType, ...noSource } = row;
  assert.equal(timeline(noSource), false);
  assert.equal(timeline({ ...row, sourceType: "DEVICE_VERIFIED:ward-3" }), false, "free-text source detail must never pass");
  assert.equal(timeline({ ...row, replaces: "x" }), false);
  assert.equal(timeline({ ...row, verifier: null }), false, "the timeline does not expose the verifier");
});

test("lineage rows validate verifier and device, and narrative fields are refused", () => {
  assert.equal(lineage(line), true);
  assert.equal(lineage({ ...line, verifier: b, device: "synthetic-device" }), true);
  assert.equal(lineage({ ...line, verifier: "x" }), false);
  assert.equal(lineage({ ...line, device: "" }), false);
  assert.equal(lineage({ ...line, device: "d".repeat(129) }), false);
  assert.equal(lineage({ ...line, verificationReason: "text" }), false);
});

test("time range is inclusive, and an invalid range shows nothing", async () => {
  const { filterByTimeRange } = await import("../apps/web/lib/observations/vitals-trend.ts");
  const rows = ["2026-11-05T10:00:00Z", "2026-11-05T11:00:00Z", "2026-11-05T12:00:00Z"].map((measuredAt) => ({ measuredAt }));
  assert.equal(filterByTimeRange(rows, null, null).rows.length, 3);
  assert.equal(filterByTimeRange(rows, "2026-11-05T11:00:00Z", "2026-11-05T12:00:00Z").rows.length, 2);
  assert.deepEqual(filterByTimeRange(rows, "2026-11-05T13:00:00Z", "2026-11-05T12:00:00Z"), { rows: [], invalid: true });
  assert.deepEqual(filterByTimeRange(rows, "not-a-date", null), { rows: [], invalid: true });
});

test("the screen labels the fields in EN and FR and states the limits", () => {
  for (const marker of ["Source type", "Type de source", "staff-attested, not registry-verified", "non vérifiée au registre", "From (UTC)", "Du (UTC)", "applies only to measurements already loaded", "déjà chargées"]) assert.ok(workspace.includes(marker), marker);
  assert.ok(workspace.includes('role="alert">{t.rangeInvalid}'));
  assert.ok(workspace.includes("rows={ranged.rows}"), "the chart follows the same range as the table");
  assert.ok(!/reference\s*range:|referenceInterval|abnormal/i.test(workspace), "no reference interval or interpretation");
});
