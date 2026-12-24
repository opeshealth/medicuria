/**
 * The health programme pages follow their drawing: addresses, menus, roles, forms, colours by stored status, both languages.
 * Needs no database, browser or running service.
 */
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
 const c = CONNECTORS.check; assert.ok(c); assert.equal(c.read.path, "drawn/check?page=0&size=100");
 assert.equal(c.read.list({ items: [{ id: "x" }] })!.length, 1); assert.equal(c.read.list({}), null);
 const r = c.read.row({ id: "c1", kind: "ELIGIBILITY", outcome: "NOT_COVERED", subjectRef: "p1", sourceRef: "CNAM", recordedAt: "2026-12-18T09:00:00Z", result: { serviceDate: "2026-12-18", schemeRef: "CSU" } });
 assert.deepEqual([r.v.f0, r.v.f1, r.v.f2, r.v.f3, r.st, r.patientRef], ["p1", "", "2026-12-18", "Not covered|Non couvert", "REJECTED", "p1"]);
 assert.equal(c.read.row({ id: "c2", outcome: "COVERED" }).v.f3, "Covered|Couvert");
 assert.equal(c.read.row({ id: "c3", outcome: "PARTIAL" }).st, "PENDING");
 const u = c.read.row({ id: "c4", outcome: "UNKNOWN" }); assert.equal(u.v.f3, "Unknown|Inconnu"); assert.equal(u.st, "HELD");
});

test("grievance: Investigate and Answer are the independent review and its decision, each with a written reason",()=>{
 const c=CONNECTORS.complaint;
 const row=c.read.row({id:"g1",status:"SUBMITTED",version:3,patientRef:"p",subject:"s"});
 assert.equal(row.st,"OPEN");
 assert.equal(c.steps!.a0.when!(row),true);assert.equal(c.steps!.a1.when!(row),false);
 assert.equal(c.steps!.a0.path(row),"uhc/applications/g1/review");
 assert.equal(c.steps!.a0.body({},row),null,"no reason, no request");
 assert.deepEqual(c.steps!.a0.body({why:"Called the patient"},row),{expectedVersion:3,reason:"Called the patient"});
 const rev=c.read.row({id:"g1",status:"UNDER_REVIEW",version:4});
 assert.equal(rev.st,"PROGRESS");
 assert.deepEqual(c.steps!.a1.body({why:"Refund agreed"},rev),{expectedVersion:4,approve:true,reason:"Refund agreed"});
 assert.equal(c.read.row({id:"g1",status:"APPROVED"}).st,"CLOSED");
});

test("drawn sign-off steps and corrections go to drawn/<screen>, carry the drawn version, and are offered in the drawn state only",()=>{
 const d=CONNECTORS.delivery;
 assert.equal(d.read.path,"drawn/delivery?page=0&size=100");
 const n=d.read.row({id:"i1",status:"RECORDED",campaignRound:"R1"});
 assert.equal(n.st,"NEW");assert.equal(n.version,0);
 assert.equal(d.steps!.a0.when!(n),true);assert.equal(d.steps!.a1.when!(n),false);
 assert.equal(d.steps!.a0.path(n),"drawn/delivery/i1/a0");
 assert.deepEqual(d.steps!.a0.body({why:"Round 1 counted"},n),{expectedVersion:0,reason:"Round 1 counted"});
 const p=d.read.row({id:"i1",status:"RECORDED",drawnStatus:"PENDING",drawnVersion:1});
 assert.equal(p.st,"PENDING");assert.equal(d.steps!.a1.when!(p),true);
 const v=CONNECTORS.vaccine,signed=v.read.row({id:"v1",status:"RECORDED",drawnStatus:"DONE",drawnVersion:1});
 assert.equal(v.steps!.a1.when!(signed),true);assert.equal(v.steps!.a1.path(signed),"drawn/vaccine/v1/corrections");
 assert.equal(v.steps!.a1.body({},signed),null);assert.deepEqual(v.steps!.a1.body({why:"Wrong lot number"},signed),{reason:"Wrong lot number"});
 const f=CONNECTORS.fever.read.row({id:"f1",status:"DONE",version:2});
 assert.equal(CONNECTORS.fever.steps!.a1.when!(f),true);assert.equal(CONNECTORS.fever.steps!.a1.path(f),"drawn/fever/f1/corrections");
});

test("surveillance and UHC drawn steps: start states, fixed reasons where the drawing has no reason field",()=>{
 const m=CONNECTORS.mcase.read.row({id:"c1",state:"confirmed",episodeRef:"E1"});
 assert.equal(m.st,"OPEN");assert.equal(CONNECTORS.mcase.steps!.a0.when!(m),true);assert.equal(CONNECTORS.mcase.steps!.a0.path(m),"drawn/mcase/c1/a0");
 const cl=CONNECTORS.caselist,o=cl.read.row({id:"c2",state:"suspected"});
 assert.equal(cl.steps!.a0.path(o),"drawn/caselist/c2/corrections");assert.equal(cl.steps!.a1.path(o),"drawn/caselist/c2/a1");
 const k=CONNECTORS.classify.read.row({id:"c3",state:"suspected",drawnStatus:"PENDING",drawnVersion:1});
 assert.equal(CONNECTORS.classify.steps!.a1.when!(k),true);assert.equal(CONNECTORS.classify.steps!.a0.when!(k),false);
 const ch=CONNECTORS.check.read.row({id:"q",outcome:"COVERED"});assert.equal(ch.st,"OK");assert.equal(CONNECTORS.check.steps!.a0.when!(ch),true);
 const out=CONNECTORS.outcome.read.row({id:"o1",status:"PROPOSED",version:2});
 assert.deepEqual(CONNECTORS.outcome.steps!.a0.body({},out),{expectedVersion:2,approve:true,reason:"SIGNED_ON_OUTCOME_REGISTER"});
 const sg=CONNECTORS.signals.read.row({id:"s1",status:"OPEN",version:1});
 assert.equal(CONNECTORS.signals.steps!.a0.path(sg),"sur/signals/s1/review");assert.equal((CONNECTORS.signals.steps!.a0.body({},sg) as {decision:string}).decision,"ACCEPT");
});
