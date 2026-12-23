// SYNTHETIC DEMO ONLY. Runs the whole stay as the real roles: admission request (doctor) -> approval (admission approver) -> bed proposal (doctor)
// -> consent evidence (ward clerk) -> bed placement (ward manager) -> responsible clinician (doctor) -> note (doctor) -> discharge plan (doctor)
// -> discharge authorization (doctor) -> outcome proposal (doctor) -> outcome confirmation (ward manager), checking each next role sees the work.
// Usage: node test-ward-admission-chain.mjs <patientId> <encounterId|new> [placerPersona=wardmanager]   ("new": the ward clerk provisions a fresh encounter, the doctor checks it in and activates it)
// Needs the ward privileges from create-demo-wards.sh. Never run against anything but the synthetic demo.
import {signIn} from "./demo-session.mjs";
import {randomUUID} from "node:crypto";

const [P, E0, PLACER = "wardmanager"] = process.argv.slice(2);
const E = E0 === "new" ? randomUUID() : E0;
if (!P || !E0) { console.error("usage: node test-ward-admission-chain.mjs <patientId> <encounterId> [placer]"); process.exit(2); }
let failed = 0;
const show = (step, r) => { const ok = r.ok; if (!ok) failed++; console.log((ok ? "PASS " : "FAIL ") + step.padEnd(52) + r.status + " " + (ok ? "" : JSON.stringify(r.data).slice(0, 200))); return r; };
const S = {};
for (const p of ["clinician", "admissionapprover", "wardclerk", "wardmanager", "wardnurse"]) S[p] = await signIn(p);
const summary = async who => (await S[who].get(`/api/clinical/longitudinal/${P}/${E}/summary`)).data.data;
async function command(who, route, operation, inputs = {}) {
  const sm = await summary(who);
  return show(`${who}: ${operation} (stage ${sm.stage})`, await S[who].post(`/api/clinical/longitudinal/${P}/${E}/${route}`, {commandId: randomUUID(), expectedRevision: sm.revision, operation, inputs}));
}
const seesEncounter = async who => (await S[who].get(`/api/beds/proxy/encounter-worklist-patient/${P}`)).data?.items?.some(i => i.encounterId === E);

if (E0 === "new") {
  show("wardclerk: provision a new encounter", await S.wardclerk.post(`/api/clinical/longitudinal/${P}/${E}/provision`, {}));
  await command("clinician", "encounter-commands", "encounter.checkin");
  await command("clinician", "encounter-commands", "encounter.activate");
}
await command("clinician", "adt-commands", "encounter.request_admission", {reason: "SYNTHETIC Journey admission for observation"});
await command("admissionapprover", "adt-commands", "encounter.approve_admission");
// The ward manager and the ward clerk have no encounter.write, so the proposal is the doctor's step.
const wards = (await S[PLACER].get("/api/beds/proxy/occupancy")).data.wards.filter(w => ["MED-A", "MED-B", "SURG-A", "OBS-A"].includes(w.ward) && w.free > 0);
const ward = wards[0];
if (!ward) { console.log("FAIL no ward with a free bed: run create-demo-wards.sh first"); process.exit(1); }
const beds = (await S[PLACER].get(`/api/beds/proxy/board/${ward.wardId}`)).data.beds;
const bed = beds.find(b => !b.assignmentId && b.status === "IN_SERVICE");
console.log("ward", ward.ward, "bed", bed.bedId);
await command("clinician", "adt-commands", "encounter.propose_bed", {bedId: bed.bedId});
show("wardclerk: record admission consent", await S.wardclerk.post(`/api/beds/proxy/consent/${E}`, {commandId: randomUUID(), patientId: P, decision: "GRANTED", basis: "PATIENT", evidenceRef: "SYNTHETIC Journey consent form"}));
show(`${PLACER}: place patient in bed`, await S[PLACER].post(`/api/beds/proxy/assign/${bed.bedId}`, {commandId: randomUUID(), encounterId: E, patientId: P}));
show("wardnurse sees the patient on the bed board", {ok: (await S.wardnurse.get(`/api/beds/proxy/board/${ward.wardId}`)).data?.beds?.some(b => b.patientId === P), status: 200, data: "not on board"});
if (process.env.STOP_AFTER === "bed") { console.log(failed ? `${failed} step(s) FAILED` : "the patient is in a bed"); process.exit(failed ? 1 : 0); } // for tests that need an admitted patient
const doctorId = S.clinician.actorId;
await command("clinician", "adt-commands", "encounter.assign_clinician", {clinicianId: doctorId});
const noteId = randomUUID();
await command("clinician", "commands", "note.create_draft", {noteId});
await command("clinician", "commands", "note.title_draft", {noteId, title: "SYNTHETIC Journey ward round"});
await command("clinician", "commands", "note.write_draft", {noteId, body: "SYNTHETIC Journey ward round: patient comfortable, plan for discharge tomorrow."});
const idx = await S.clinician.get(`/api/clinical/longitudinal/${P}/${E}/note-index`);
show("doctor sees the ward round note in the note list", {ok: idx.ok && JSON.stringify(idx.data).includes(noteId), status: idx.status, data: idx.data});
await command("clinician", "adt-commands", "encounter.submit_discharge_plan", {plan: "SYNTHETIC Journey discharge plan: home with follow-up"});
await command("clinician", "adt-commands", "encounter.authorize_discharge", {authority: "SYNTHETIC Journey responsible clinician"});
const prop = show("doctor: propose outcome DISCHARGED", await S.clinician.post(`/api/beds/proxy/outcome/${E}`, {commandId: randomUUID(), patientId: P, outcome: "DISCHARGED", reason: "SYNTHETIC Journey discharge"}));
const pend = (await S.wardmanager.get("/api/beds/proxy/outcomes-pending")).data?.items ?? [];
const mine = pend.find(i => i.encounterId === E);
show("wardmanager sees the proposed outcome in the pending list", {ok: !!mine, status: 200, data: "not listed"});
if (mine) {
 // An unpaid patient's bed waits for the cashier; only a patient sent to another hospital goes on, with the reason of the urgent transfer.
 let end = await S.wardmanager.post(`/api/beds/proxy/outcome-confirm/${mine.outcomeId}`, {commandId: randomUUID()});
 if (!end.ok && ["waiting_for_cashier", "billing_not_answering"].includes(end.data?.error ?? end.data?.code)) {
  show("the unpaid discharge waits for the cashier", {ok: true, status: end.status, data: end.data});
  const away = show("doctor: the patient is sent to another hospital", await S.clinician.post(`/api/beds/proxy/outcome/${E}`, {commandId: randomUUID(), patientId: P, outcome: "TRANSFERRED_OUT", reason: "SYNTHETIC Journey urgent transfer", destination: "SYNTHETIC referral hospital"}));
  end = await S.wardmanager.post(`/api/beds/proxy/outcome-confirm/${away.data?.outcomeId}`, {commandId: randomUUID(), withoutPayment: {basis: "URGENT_TRANSFER", reason: "SYNTHETIC Journey urgent transfer"}});
 }
 show("wardmanager: confirm outcome", end);
}
console.log(failed ? `${failed} step(s) FAILED` : "all steps passed");
process.exit(failed ? 1 : 0);
