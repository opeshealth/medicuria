import test from "node:test";
import assert from "node:assert/strict";
import {SPEC} from "./spec.generated.ts";
import {AREAS,OLD_TO_DRAWN,hrefOf,menuOf,placeOf,resolvePage,roleOfProfile,screenIds,slugsOf,detailedFor,ROLE_IDS} from "./routes.ts";
import {CONNECTORS,connectedScreens,stateLabel,stateOf,whyNoRead} from "./connectors.ts";
import {checkForm,csvOf,L2,stepsFor} from "./logic.ts";

test("every drawn register has one address and every menu entry exists", () => {
 for (const id of screenIds()) assert.ok(placeOf(id), id + " has no address");
 const seen = new Set<string>();
 for (const id of screenIds()) { const h = hrefOf(id); assert.ok(!seen.has(h), "duplicate " + h); seen.add(h); }
 for (const r of ROLE_IDS) for (const id of menuOf(r)) assert.ok(SPEC.screens[id], r + " " + id);
 assert.ok(menuOf("coverage").includes("tariffs") && menuOf("finance").includes("tariffs") && menuOf("director").includes("tariffs"));
});
test("there are seven roles and the drawn forms are all present", () => {
 assert.equal(SPEC.people.length, 7);
 const forms = new Set<string>();
 for (const s of Object.values(SPEC.screens)) { if (s.create) forms.add(s.create[0]); for (const a of s.acts) forms.add(a.en); }
 forms.add("Correct details"); forms.add("Attach a file");
 assert.ok(forms.size >= 82, "forms " + forms.size);
});
test("old addresses answer with the drawn equal, or keep their own page", () => {
 for (const area of AREAS) for (const [old, id] of Object.entries(OLD_TO_DRAWN[area])) {
  const r = resolvePage(area, old); assert.equal(r.kind, "replaced"); if (r.kind === "replaced") assert.equal(r.screen.id, id);
  assert.ok(slugsOf(area).includes(old));
 }
 assert.equal(resolvePage("health-financing", "cashier").kind, "old");
 assert.equal(resolvePage("nowhere", "x").kind, "none");
 assert.match(detailedFor("exchange", "connect") ?? "", /exchange\/connection\?view=detailed/);
});
test("a profile is mapped to its drawn role; anything else is not claimed as known", () => {
 assert.deepEqual(roleOfProfile("R51"), { role: "surv", known: true });
 assert.deepEqual(roleOfProfile("R55"), { role: "director", known: true });
 assert.equal(roleOfProfile("R01").known, false);
 assert.equal(roleOfProfile(null).known, false);
});
test("connectors only name registers of the drawing and never carry sample rows", () => {
 for (const id of connectedScreens()) { assert.ok(SPEC.screens[id]); assert.ok(CONNECTORS[id].read.path.length > 0); }
 for (const id of screenIds()) if (!CONNECTORS[id]) assert.ok(whyNoRead(id)[0].length > 10);
 const row = CONNECTORS.signals.read.row({ id: "a1", status: "OPEN", signalType: "MANUAL", conditionCode: "MEASLES", observedAt: "2026-12-16T08:00:00Z", version: 3 });
 assert.equal(row.st, "NEW"); assert.equal(row.v.f3, "2026-12-16"); assert.equal(row.version, 3);
});
test("the colour comes from the stored status, an unknown status stays grey", () => {
 assert.equal(stateOf("REJECTED"), "REJECTED"); assert.equal(stateLabel("REJECTED", "en").tone, "urg");
 assert.equal(stateLabel("ACTIVE", "en").tone, "ok");
 assert.equal(stateLabel("SOMETHING_NEW", "en").tone, "rou"); assert.equal(stateLabel("", "en").text, "–");
});
test("writes carry the stored version and a written reason, and are only offered in the right state", () => {
 const w = CONNECTORS.errors.steps!.a0; const it = CONNECTORS.errors.read.row({ id: "e1", status: "OPEN", version: 2, dataset: "d" });
 assert.equal(w.when!(it), true); assert.deepEqual(w.body({ why: "check the code" }, it), { expectedVersion: 2, action: "PROPOSE", resolution: "REDRIVE", correctedSourceRef: null, reason: "check the code" });
 const t = CONNECTORS.tariffs.read.row({ id: "t1", status: "ACTIVE", version: 1 });
 assert.equal(CONNECTORS.tariffs.steps!.a1.when!(t), false); assert.equal(CONNECTORS.tariffs.steps!.a2.when!(t), true);
});
test("form checks follow the drawing", () => {
 const s = SPEC.screens.fever; const words = { fill: "Fill in: ", zero: "Zero or more.", tick: "Tick.", date: "Date." };
 assert.match(checkForm(s.f, {}, "en", words) ?? "", /^Fill in: Patient record/);
 assert.equal(checkForm(s.f, { f0: "PP-1", f1: "-3", f2: "2", f4: "Low|Faible" }, "en", words), words.zero);
 assert.equal(checkForm(s.f, { f0: "PP-1", f1: "39", f2: "2", f4: "Low|Faible" }, "en", words), null);
 assert.equal(checkForm([], {}, "en", words, { confirm: true }), "Tick.");
 assert.match(checkForm([], {}, "en", words, { reason: true }) ?? "", /Reason/);
});
test("text in two languages, steps by state and role, spreadsheet safety", () => {
 assert.equal(L2("Low|Faible", "fr"), "Faible"); assert.equal(L2("Plain", "fr"), "Plain");
 assert.deepEqual(stepsFor(SPEC.screens.fever, "NEW", "clinician").map(a => a.en), ["Sign"]);
 assert.deepEqual(stepsFor(SPEC.screens.fever, "NEW", "finance"), []);
 assert.match(csvOf([["=1+1", 'a"b']]), /"'=1\+1";"a""b"/);
});

test("the hospital's currency is the {currency} token in the drawn labels, never a typed code", () => {
 const text = JSON.stringify(SPEC);
 assert.ok(!/\b(?:XAF|XOF|EUR|USD|FCFA)\b/.test(text));
 assert.ok(text.includes("{currency}"));
});

test("coverage checks read the stored eligibility answers; the result word comes from the stored outcome", () => {
 const c = CONNECTORS.check; assert.ok(c); assert.equal(c.read.path, "uhc/answers?kind=ELIGIBILITY");
 assert.equal(c.read.list({ items: [{ id: "x" }] })!.length, 1); assert.equal(c.read.list({}), null);
 const r = c.read.row({ id: "c1", kind: "ELIGIBILITY", outcome: "NOT_COVERED", subjectRef: "p1", sourceRef: "CNAM", recordedAt: "2026-12-18T09:00:00Z", result: { serviceDate: "2026-12-18", schemeRef: "CSU" } });
 assert.deepEqual([r.v.f0, r.v.f1, r.v.f2, r.v.f3, r.st, r.patientRef], ["p1", "", "2026-12-18", "Not covered|Non couvert", "REJECTED", "p1"]);
 assert.equal(c.read.row({ id: "c2", outcome: "COVERED" }).v.f3, "Covered|Couvert");
 assert.equal(c.read.row({ id: "c3", outcome: "PARTIAL" }).st, "PENDING");
 const u = c.read.row({ id: "c4", outcome: "UNKNOWN" }); assert.equal(u.v.f3, "Unknown|Inconnu"); assert.equal(u.st, "HELD");
});
