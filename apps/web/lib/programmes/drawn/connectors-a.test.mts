/**
 * Health programme pages, part A: each reads through an allowed address and sends changes with the version it read.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {CONNECTORS} from "./connectors.ts";
import {allowed,query} from "../proxy-policy.ts";
import {isAllowed} from "../../billing-and-cashier/proxy-policy.ts";
import {policy as insurancePolicy} from "../../insurance/proxy-policy.ts";

const A=["access","check","checkin","claims2","community","consume","contacts","credit","estimate","events","feedback","fever","investig"];
const ID="0b7c1f0e-3d4b-4c8e-9a1f-2b3c4d5e6f70";

test("every part A page reads a list, through a route its proxy allows", () => {
 for (const k of A) {
  const c = CONNECTORS[k]; assert.ok(c, k);
  const [path, q = ""] = c.read.path.split("?");
  if (c.read.via === "billing") assert.ok(isAllowed("GET", path), k);
  else if (c.read.via === "insurance") assert.ok(insurancePolicy("GET", path), k);
  else { assert.ok(allowed("GET", path), k); assert.ok(query("GET", path, new URLSearchParams(q)), k); }
 }
});

test("register writes go to the allowed create and step routes with the stored version", () => {
 const c = CONNECTORS.community;
 assert.ok(allowed("POST", c.create!.path));
 const it = c.read.row({ id: ID, status: "PENDING", version: 2, area: "Bonaberi", eventText: "Rash", peopleAffected: 3 });
 assert.deepEqual([it.v.f0, it.v.f1, it.v.f2, it.st], ["Bonaberi", "Rash", "3", "PENDING"]);
 assert.equal(c.steps!.a0.when!(it), false); assert.equal(c.steps!.a1.when!(it), true);
 assert.ok(allowed("POST", c.steps!.a1.path(it)));
 assert.deepEqual(c.steps!.a2.body({ why: "Need the ages" }, it), { expectedVersion: 2, reason: "Need the ages" });
 assert.deepEqual(c.create!.body({ f0: "Bonaberi", f1: "Rash", f2: "3" }), { values: { area: "Bonaberi", event: "Rash", peopleAffected: "3" } });
});

test("drawn options travel as service codes and come back as the drawn words", () => {
 const f = CONNECTORS.fever;
 assert.deepEqual(f.create!.body({ f0: ID, f1: "38.5", f2: "2", f4: "High|Élevé" }), { values: { patientRef: ID, temperature: "38.5", feverDays: "2", risk: "HIGH" } });
 assert.equal(f.create!.body({ f0: ID, f1: "38.5", f2: "2", f4: "?" }), null);
 const r = f.read.row({ id: ID, status: "NEW", temperatureTenths: 385, feverDays: 2, risk: "HIGH", patientRef: ID });
 assert.equal(r.v.f1, "38.5"); assert.match(r.v.f4, /^High\|/); assert.equal(r.patientRef, ID);
 const e = CONNECTORS.estimate.create!.body({ f0: ID, f1: "SVC-A\nSVC-B", f2: "1", f3: "1", f4: "0", f5: "Yes|Oui" });
 assert.deepEqual(e, { values: { patientRef: ID, services: "SVC-A\nSVC-B", explained: true } }, "amounts are priced by the service, never typed");
 assert.deepEqual(CONNECTORS.checkin.create!.body({ f0: ID, f1: "No card", f2: "Emergency: treat first|Urgence" }), { values: { patientRef: ID, problem: "No card", decision: "EMERGENCY_FIRST" } });
});

test("billing, insurance and the access report map their own fields; no part A page keeps a no-service reason", () => {
 const cr = CONNECTORS.credit.read.row({ creditNoteId: ID, invoiceId: ID, creditNoteNumber: 12, amountMinor: 5000, currency: "XAF", reason: "Duplicate" });
 assert.deepEqual([cr.ref, cr.v.f2, cr.v.f3, cr.st], ["12", "5000 XAF", "Duplicate", "DONE"]);
 assert.equal(CONNECTORS.claims2.read.row({ id: ID, status: "SUBMITTED", totalMinor: 9000, currency: "XAF", patientRef: ID }).st, "SENT");
 const ac = CONNECTORS.access.read.row({ id: "2026-12", period: "2026-12", served: 4, refused: 1, status: "OPEN" });
 assert.deepEqual([ac.v.f0, ac.v.f1, ac.v.f2], ["2026-12", "4", "1"]);
 assert.ok(isAllowed("GET", "credit-notes"));
});
