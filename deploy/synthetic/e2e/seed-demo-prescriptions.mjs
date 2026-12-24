// SYNTHETIC DEMO ONLY. Writes prescriptions for the care-scope patients named in PATIENTS through the same BFF routes the prescribing screen uses: the doctor
// (clinician) drafts and runs the safety assessment, a different person (medauthorizer) checks and authorizes. Each prescription stops at the stage named
// for it (DRAFT, ASSESSED or AUTHORIZED), so the doctor's worklist, the authorizer's queue and the pharmacy dispensing queue all have work.
// The safety assessment needs the patient's allergy status: where a patient has none, the doctor records "no known allergies" as a SYNTHETIC test fixture
// (not a clinical statement); a patient that already has a status is left as it is. Nothing is bypassed: a refusal is printed with its code.
// Medicines come from the approved demo formulary (import/formulary-cm-demo.mjs). No database writes. Each run writes NEW prescriptions.
// Run: PATIENTS=id,id node deploy/synthetic/e2e/seed-demo-prescriptions.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const UNITS = "urn:synthetic-demo:units", ROUTES = "urn:synthetic-demo:routes", FREQ = "urn:synthetic-demo:frequencies";
const doctor = await signIn("clinician"), authorizer = await signIn("medauthorizer"), med = "/api/medication/proxy/";
const rowsOf = d => Array.isArray(d) ? d : (d?.items ?? d?.rows ?? []);
const patients = (process.env.PATIENTS || "").split(",").filter(Boolean);
const visits = [];
for (const p of patients) {
  const open = rowsOf((await doctor.get(`/api/beds/proxy/encounter-worklist-patient/${p}`)).data).find(i => (i.stage ?? i.status) === "ACTIVE");
  if (open) visits.push({patient: p, encounter: open.encounterId});
}
if (!visits.length) { console.log("no open visit in the care scope (set PATIENTS=id,id)"); process.exit(1); }
const formulary = rowsOf((await doctor.get("/api/content/proxy/formulary?status=APPROVED&size=100")).data);
const entry = code => formulary.find(e => JSON.stringify(e).includes(code));
// formulary code, units per dose, frequency, days, quantity, target stage
const PLAN = [
  ["CM_PARACETAMOL_500_TAB", "1", "THREE_TIMES_DAILY", "3", "9", "AUTHORIZED"], ["CM_AMOXICILLINE_500", "1", "THREE_TIMES_DAILY", "7", "21", "AUTHORIZED"],
  ["CM_METFORMINE_500_TAB", "1", "TWICE_DAILY", "30", "60", "AUTHORIZED"], ["CM_AMLODIPINE_5_TAB", "1", "ONCE_DAILY", "30", "30", "AUTHORIZED"],
  ["CM_IBUPROFENE_400_TAB", "1", "THREE_TIMES_DAILY", "5", "15", "AUTHORIZED"], ["CM_OMEPRAZOLE_20_GEL", "1", "ONCE_DAILY", "14", "14", "AUTHORIZED"],
  ["CM_METRONIDAZOLE_500_TAB", "1", "THREE_TIMES_DAILY", "7", "21", "AUTHORIZED"], ["CM_ACIDE_FOLIQUE_5_TAB", "1", "ONCE_DAILY", "30", "30", "AUTHORIZED"],
  ["CM_SELS_FERREUX_100_TAB", "1", "TWICE_DAILY", "30", "60", "AUTHORIZED"], ["CM_CETIRIZINE_10_TAB", "1", "ONCE_DAILY", "7", "7", "AUTHORIZED"],
  ["CM_PARACETAMOL_500_TAB", "2", "THREE_TIMES_DAILY", "5", "30", "ASSESSED"], ["CM_AMOXICILLINE_500", "1", "TWICE_DAILY", "5", "10", "ASSESSED"],
  ["CM_SRO_ZINC_COMPRIME", "1", "ONCE_DAILY", "10", "10", "ASSESSED"], ["CM_IBUPROFENE_400_TAB", "1", "TWICE_DAILY", "3", "6", "DRAFT"], ["CM_AMLODIPINE_5_TAB", "2", "ONCE_DAILY", "30", "60", "DRAFT"],
].slice(0, Number(process.env.LIMIT || 1e9));
const refusal = r => `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 220)}`;
const seen = new Set();
let stopped = 0, n = 0;
for (const [code, dose, frequency, days, quantity, target] of PLAN) {
  const v = visits[n++ % visits.length], e = entry(code);
  let why = "", reached = "", orderId = "";
  const step = async (name, who, path, body) => {
    if (why) return null;
    const r = await who.post(med + path, {commandId: randomUUID(), ...body});
    if (!r.ok) { why = `${name} as ${who.persona}: ${refusal(r)}`; return null; }
    reached = name; return r.data;
  };
  if (!e) why = "not on the approved formulary";
  if (!why && !seen.has(v.patient)) {
    seen.add(v.patient);
    const summary = await doctor.get("/api/allergies/proxy/summary/" + v.patient);
    const known = summary.ok && summary.data?.assessmentState && summary.data.assessmentState !== "NOT_ASSESSED";
    if (!known) { const al = await doctor.post("/api/allergies/proxy/assess/" + v.patient, {commandId: randomUUID(), kind: "NO_KNOWN_ALLERGIES", sourceType: "CLINICIAN"});
      console.log(`allergy status ${v.patient}: ${al.ok ? "recorded (SYNTHETIC fixture)" : refusal(al)}`); }
  }
  const draft = await step("DRAFT", doctor, "draft", {patientId: v.patient, encounterId: v.encounter, formularyEntryId: e?.id, formularyVersion: e?.versionNo ?? e?.version ?? 1, priority: "routine",
    dose: {value: dose, unitSystem: UNITS, unitCode: "UNIT"}, route: {system: ROUTES, code: "ORAL"}, frequency: {system: FREQ, code: frequency}, asNeeded: false,
    duration: {value: days, unitSystem: UNITS, unitCode: "DAY"}, dispenseQuantity: {value: quantity, unitSystem: UNITS, unitCode: "UNIT"}, indicationText: "Prescription entered at set-up, not a clinical indication"});
  orderId = draft?.orderId ?? draft?.id ?? "";
  const detail = async who => (await who.get(med + "detail/" + orderId)).data;
  if (orderId && target !== "DRAFT") { const d = await detail(doctor); await step("ASSESSED", doctor, "assess/" + orderId, {ifVersion: d.version}); }
  if (orderId && target === "AUTHORIZED" && !why) {
    let d = await detail(authorizer); await step("CHECKED", authorizer, "check/" + orderId, {ifVersion: d.version});
    if (!why) { d = await detail(authorizer); await step("AUTHORIZED", authorizer, "authorize/" + orderId, {ifVersion: d.version, basisRevision: d.assessedRevision ?? d.currentRevision}); }
  }
  if (why) stopped++;
  console.log(`${code} x${quantity} for ${v.patient.slice(0, 8)} -> ${target}: ${why ? `STOPPED after ${reached || "nothing"}: ${why}` : "reached"} ${orderId}`);
}
console.log(stopped ? `${stopped} prescription(s) stopped at a refusal` : "demo prescriptions written");
process.exit(stopped ? 1 : 0);
