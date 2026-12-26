/**
 * Health programme pages, part B: each reads through an allowed address, and the Health ID shown is only one that was issued.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {CONNECTORS,whyNoRead} from "./connectors.ts";
import {allowed,query} from "../proxy-policy.ts";

const B = ["labreview", "lookup", "mtest", "plan", "severe", "outcome", "outcomes", "mover", "payer", "reserve", "sdash", "vaccine"];

test("part B pages read through an allowed programmes route and lose their 'no service' reason", () => {
 for (const id of B) {
  const c = CONNECTORS[id]; assert.ok(c, id);
  const [path, qs] = c.read.path.split("?");
  assert.ok(allowed("GET", path), id + " " + path);
  assert.ok(query("GET", path, new URLSearchParams(qs ?? "")), id + " query " + qs);
  assert.equal(whyNoRead(id)[0], "No service gives this list yet.", id);
  assert.equal(c.read.list({}), null, id + " a reply without items is not an empty list");
 }
 assert.ok(!query("GET", "mal/outcomes", new URLSearchParams("status=BOGUS")));
});

test("lab results keep only LAB_RESULT links; links show the owner reference", () => {
 const l = CONNECTORS.labreview.read;
 const rows = l.list({ items: [{ id: "a", kind: "LAB_RESULT" }, { id: "b", kind: "LAB_ORDER" }] })!;
 assert.deepEqual(rows.map(r => r.id), ["a"]);
 const r = l.row({ id: "a", kind: "LAB_RESULT", patientRef: "p1", testCode: "RDT", targetRef: "RES-1", targetVersion: 2, status: "ACTIVE" });
 assert.deepEqual([r.v.f0, r.v.f1, r.v.f2, r.st, r.patientRef], ["p1", "RDT", "RES-1 v2", "NEW", "p1"], "a live link is New until its drawn step is taken");
 assert.equal(l.row({ id: "a", kind: "LAB_RESULT", status: "ACTIVE", drawnStatus: "DONE", drawnVersion: 1 }).st, "DONE");
 assert.equal(CONNECTORS.severe.read.row({ id: "s", kind: "ADMISSION", targetRef: "ADM-1", status: "WITHDRAWN" }).st, "OFF");
});

test("Health ID column is only what OHN issued; outcomes use the drawn words", () => {
 const p = CONNECTORS.lookup.read.row({ id: "h", status: "PENDING", patientRef: "p1" });
 assert.deepEqual([p.v.f0, p.v.f1, p.st], ["", "p1", "PENDING"]);
 assert.equal(CONNECTORS.lookup.read.row({ id: "h2", status: "ISSUED", healthId: "OHN-9" }).v.f0, "OHN-9");
 const o = CONNECTORS.outcome.read.row({ id: "o", caseId: "c1", episodeRef: "EP-1", outcome: "RECOVERED", outcomeDate: "2026-06-15", status: "PROPOSED", reason: "note" });
 assert.deepEqual([o.v.f0, o.v.f1, o.v.f2, o.v.f3, o.st], ["EP-1", "Cured|Guéri", "2026-06-15", "note", "NEW"]);
 assert.equal(CONNECTORS.outcomes.read.row({ id: "o", outcome: "DIED", sourceRef: "DISCH-1", status: "REVIEWED" }).v.f2, "DISCH-1");
});

test("the five remaining pages: owner views fail closed, thresholds and words come from the service", () => {
 assert.equal(CONNECTORS.payer.read.list({ state: "UNAVAILABLE", payers: [] }), null);
 const p = CONNECTORS.payer.read.row({ payerRef: "CNPS", currency: "XAF", billedMinor: 5000, receivedMinor: 2000 });
 assert.deepEqual([p.v.f0, p.v.f1, p.v.f2], ["CNPS", "5000 XAF", "2000 XAF"]);
 assert.equal(CONNECTORS.reserve.read.list({ state: "INCOMPLETE", items: [] }), null);
 const r = CONNECTORS.reserve.read.row({ id: "a", status: "SUBMITTED", patientRef: "p", estimateMinor: 10, currency: "XAF", requestedTo: "2026-12-31" });
 assert.deepEqual([r.st, r.v.f2, r.v.f3], ["SENT", "10 XAF", "2026-12-31"]);
 const w = CONNECTORS.sdash.read.row({ conditionCode: "MAL", labelEn: "Malaria", thisWeek: 7, lastWeek: 3, threshold: 5, status: "ALERT" });
 assert.deepEqual([w.v.f0, w.v.f1, w.v.f2, w.v.f3, w.st], ["Malaria", "7", "5", "Up|En hausse", "ALERT"]);
 const m = CONNECTORS.mover.read.row({ period: "2026-12", unit: null, feverCases: 4, tested: 3, positive: 2, deaths: 0 });
 assert.deepEqual([m.v.f0, m.v.f1, m.v.f4, m.v.f5, m.id], ["", "4", "0", "2026-12", "2026-12"]);
 const v = CONNECTORS.vaccine.read.row({ id: "v", status: "RECORDED", patientRef: "p", productCode: "RTS-S", quantity: "1", unit: "dose", deliveredAt: "2026-12-01T08:00:00Z" });
 assert.deepEqual([v.v.f1, v.v.f3, v.st], ["RTS-S 1 dose", "2026-12-01", "NEW"], "recorded, not yet signed");
});

test("an outcome keeps the whole number of its case and its patient, so the page can show the person", () => {
 const caseId = "0f0e0d0c-1111-4222-8333-444455556666", patientRef = "aaaaaaaa-1111-4222-8333-444455556666";
 for (const id of ["outcome", "outcomes"]) {
  const o = CONNECTORS[id].read!.row({ id: "o", caseId, patientRef, outcome: "RECOVERED", status: "PROPOSED" });
  assert.deepEqual([o.v.f0, o.patientRef, o.ref], [caseId, patientRef, "0f0e0d0c"]);
 }
});
