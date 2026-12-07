// SYNTHETIC DEMO ONLY. Walks the care-scope patients named in PLAN through triage as the triage nurse, through the same BFF routes the triage screens
// call (arrival, arrival reason, first look, queue, payment check, call, assessment, vital signs, signature). Each patient stops at the stage named for it,
// so the triage board and the doctor's consultation queue both have work. Nothing is bypassed: a refused step is printed with its code and that patient
// stops there. No database writes. Every value is invented (SYNTHETIC): not a clinical observation. Each run opens NEW triage cases unless EXISTING names one.
// Run: PLAN='[["<patientId>","SIGNED"],["<patientId>","QUEUED"],["<patientId>","EMERGENCY"],["<patientId>","VITALS"]]' node deploy/synthetic/e2e/seed-demo-triage.mjs
//      EXISTING='{"<patientId>":"<caseId>"}' continues a case that is still at ARRIVED; with START_AT=PAYMENT_CHECK it continues a case already in the
//      triage queue. A routine call needs the registration paid first (seed-demo-registration-payments.mjs): run QUEUED, pay, then continue.
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const PLAN = JSON.parse(process.env.PLAN || "[]"), EXISTING = JSON.parse(process.env.EXISTING || "{}");
const nurse = await signIn("triagenurse");
const stations = (await nurse.get("/api/clinical/triage/stations")).data?.stations ?? [];
const STATION = stations.find(s => s.active)?.id;
if (!PLAN.length || !STATION) { console.log("PLAN is empty or no active triage station"); process.exit(1); }
const COMPLAINTS = ["Fever and headache for two days", "Cough and shortness of breath", "Abdominal pain since this morning", "Follow-up of high blood pressure", "Painful swollen ankle after a fall", "Dizziness and fatigue", "Chest pain"];
const VITALS = [["BODY_TEMPERATURE", "°C", ["37.2", "38.4", "36.8", "37.0", "36.9", "37.6", "37.1"]], ["HEART_RATE", "/min", ["82", "104", "76", "88", "92", "70", "118"]],
  ["BP_SYSTOLIC", "mmHg", ["124", "118", "132", "158", "126", "108", "96"]], ["BP_DIASTOLIC", "mmHg", ["78", "74", "84", "96", "80", "68", "60"]],
  ["RESPIRATORY_RATE", "/min", ["16", "22", "15", "17", "16", "14", "24"]], ["SPO2_ROOM_AIR", "%", ["98", "94", "99", "97", "98", "99", "92"]], ["PAIN_SCORE", "/10", ["3", "2", "6", "1", "7", "0", "8"]]];
// The screen each command belongs to (the BFF refuses a command sent from another screen).
const SCREEN = {ARRIVAL_REASON: "M03-S02", FIRST_LOOK: "M03-S01", QUEUE_ENQUEUE: "M03-S01", PAYMENT_CHECK: "M03-S01", QUEUE_CALL: "M03-S01", ASSESSMENT_BEGIN: "M03-S03", ASSESSMENT_NARRATIVE: "M03-S03", OBSERVATION_RECORD: "M03-S03", ASSESSMENT_ATTEST: "M03-S03"};
let stopped = 0, i = 0;
for (const [patient, target] of PLAN) {
  const k = i++, caseId = EXISTING[patient] || randomUUID(), emergency = target === "EMERGENCY";
  let rev = 0, why = "", last = "";
  if (!EXISTING[patient]) { const r = await nurse.post("/api/clinical/triage/intake", {caseId, commandId: randomUUID(), patientId: patient}); if (!r.ok) why = `intake: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`; }
  const read = async () => (await nurse.get(`/api/clinical/triage/${patient}/${caseId}`)).data?.case;
  const plan = [
    ["ARRIVAL_REASON", {text: COMPLAINTS[k % COMPLAINTS.length] + " (SYNTHETIC)"}],
    ["FIRST_LOOK", emergency ? {text: "EMERGENCY", rationale: "SYNTHETIC demo: emergency signs at first look"} : {text: "NO_EMERGENCY_SIGNS"}],
    ["QUEUE_ENQUEUE", {reference: STATION}],
    ...(target === "QUEUED" || emergency ? [] : [["PAYMENT_CHECK", {}], ["QUEUE_CALL", {}], ["ASSESSMENT_BEGIN", {}],
      ["ASSESSMENT_NARRATIVE", {text: "Presenting complaint: " + COMPLAINTS[k % COMPLAINTS.length] + " (SYNTHETIC demo)"}],
      ...VITALS.map(([code, unit, values]) => ["OBSERVATION_RECORD", {observation: {id: randomUUID(), code, value: values[k % values.length], unit, takenAt: new Date().toISOString()}}]),
      ...(target === "SIGNED" ? [["ASSESSMENT_ATTEST", {}]] : [])]),
  ];
  const from = process.env.START_AT && EXISTING[patient] ? Math.max(0, plan.findIndex(([a]) => a === process.env.START_AT)) : 0;
  for (const [action, extra] of plan.slice(from)) {
    if (why) break;
    rev = (await read())?.revision ?? rev;
    const r = await nurse.post(`/api/clinical/triage/commands/${patient}/${caseId}`, {screen: SCREEN[action], commandId: randomUUID(), expectedRevision: rev, action, ...extra});
    if (!r.ok) why = `${action}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`; else last = action;
  }
  if (why) stopped++;
  console.log(`${patient} case ${caseId} -> ${target}: ${why ? `STOPPED after ${last || "intake"}: ${why}` : "reached, stage " + (await read())?.stage}`);
}
console.log(stopped ? `${stopped} patient(s) stopped at a refusal` : "triage demo cases in place");
process.exit(stopped ? 1 : 0);
