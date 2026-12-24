// SYNTHETIC DEMO ONLY. Fills the reception day: registers a few NEW fictional outpatients through the registration route (the registrar, after the duplicate
// search the screen runs), has a different person (identityadmin) verify each identity, has the registrar issue a booking identity proof, and has the
// scheduler book each one into a clinic slot of the chosen day and confirm some of them. Everything goes through the app's own BFF routes: no database writes.
// Why new patients: the registry issues an identity proof only for a patient registered through the application (the baseline patients were loaded by the
// seed and are refused with registrar_unknown), and an appointment cannot be booked without a proof.
// Re-runnable: a person already registered (same name and birth date) is reused; one already holding an appointment that day is skipped.
// Every name is invented. Run: node deploy/synthetic/e2e/seed-demo-appointments.mjs   (env DAY=YYYY-MM-DD, default: the next day with open clinic slots)
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const PEOPLE = [["Clarisse Mbarga", "1991-03-14", "female", "fr"], ["Emmanuel Ndongo", "1984-11-02", "male", "fr"], ["Solange Tchoua", "1976-06-21", "female", "fr"],
  ["Patrick Essomba", "2001-01-30", "male", "en"], ["Brigitte Kamga", "1968-09-09", "female", "fr"], ["Serge Nkoulou", "1995-12-17", "male", "en"],
  ["Mireille Atangana", "1988-04-05", "female", "fr"], ["Didier Ewane", "1959-08-26", "male", "fr"], ["Aïcha Njoya", "2012-02-11", "female", "fr"], ["Thomas Biloa", "1973-07-19", "male", "en"]];
const reg = await signIn("registrar"), admin = await signIn("identityadmin"), sch = await signIn("scheduler");
const R = "/api/registry/proxy/", S = "/api/scheduling/proxy/";
let failed = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what} as ${r.who ?? ""}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
const clinic = must(await sch.get(S + "resources"), "resources").find(x => x.resource_type === "CLINIC" && x.status === "ACTIVE");
if (!clinic) { console.log("no active CLINIC resource (run seed-demo-staff-config.mjs first)"); process.exit(1); }
// Open clinic slots of the day (UTC window wide enough for the facility zone).
let day = process.env.DAY, slots = [];
for (let i = 0; i < 7 && !slots.length; i++) {
  const d = process.env.DAY || new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
  const a = must(await sch.get(S + `resources/${clinic.id}/availability?from=${d}T00:00:00Z&to=${d}T23:59:00Z`), "availability");
  slots = (a.slots ?? []).filter(s => Date.parse(s.startsAt) > Date.now()); day = d;
  if (process.env.DAY) break;
}
if (!slots.length) { console.log(`no open clinic slot on ${day}`); process.exit(1); }
const booked = must(await sch.get(S + `appointments/day?from=${day}T00:00:00Z&to=${day}T23:59:00Z&limit=100`), "appointments of the day");
const held = new Set((booked.items ?? booked ?? []).map(a => a.patientRef ?? a.patient_ref));
let n = 0;
for (const [name, dob, sex, language] of PEOPLE) {
  const k = n++;
  try {
    const hits = must(await reg.post(R + "search", {legalName: name, dateOfBirth: dob}), "duplicate search").items ?? [];
    let patient = hits[0]?.patientId, note = "reused";
    if (!patient) { patient = must(await reg.post(R + "register", {commandId: randomUUID(), legalName: name, dateOfBirth: dob, estimatedAgeYears: null, birthInformation: "KNOWN", language, administrativeSex: sex, duplicateReviewCleared: true, identityDocumentType: "NONE"}), "register").patientId; note = "registered"; }
    if (held.has(patient)) { console.log(`${name}: already has an appointment on ${day}`); continue; }
    const rec = must(await reg.get(R + "read/" + patient), "read");
    if (rec.identityStatus !== "VERIFIED") must(await admin.post(R + "verify/" + patient, {commandId: randomUUID(), expectedRevision: rec.revision, evidenceRef: "SYNTHETIC-DEMO-ID-CHECK-" + String(k + 1).padStart(4, "0")}), "verify identity (identityadmin)");
    const proof = must(await reg.post(R + "identity-proof/" + patient, {commandId: randomUUID(), purpose: "BOOK", evidenceKind: "DEMOGRAPHICS", legalName: name, dateOfBirth: dob}), "identity proof");
    const shown = must(await reg.post(S + "patient-proofs", {token: proof.token}), "present proof (the clerk who issued it)");
    const slot = slots[k % slots.length === k ? k : k % slots.length];
    const appt = must(await reg.post(S + "appointments", {patientRef: shown.patientRef, proofId: shown.proofId, slotId: slot.slotId}), "book");
    const id = appt.id ?? appt.appointmentId;
    let state = appt.status ?? "booked";
    if (k % 2 === 0 && id) { const now = must(await sch.get(S + "appointments/" + id), "read appointment"); const c = await sch.post(S + `appointments/${id}/confirm`, {expectedVersion: now.version}); state = c.ok ? (c.data.status ?? "CONFIRMED") : `${state} (confirm refused: HTTP ${c.status} ${JSON.stringify(c.data).slice(0, 120)})`; }
    console.log(`${name}: ${note}, ${slot.startsAt} ${state} ${id ?? ""} patient ${patient}`);
  } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}
console.log(failed ? `${failed} step(s) failed` : `reception day ${day} filled`);
process.exit(failed ? 1 : 0);
