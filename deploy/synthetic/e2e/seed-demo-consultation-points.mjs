// SYNTHETIC DEMO ONLY. Creates the hospital's consultation points and assigns the demo doctors to them, through the app's own BFF route, as the
// organisation administrator (orgeditor, the only persona holding consultation:manage). Then the triage nurse places the care-scope patients named in
// PATIENTS in a point's queue (source REGISTRATION), so the doctor's consultation queue has waiting patients. The service decides eligibility (vital signs,
// payment): a patient it holds back is printed with the state it gave. No database writes. Re-runnable: existing points and assignments are kept.
// Run: PATIENTS=id,id node deploy/synthetic/e2e/seed-demo-consultation-points.mjs
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {signIn} from "./demo-session.mjs";

const base = "/api/clinical/triage/consultation/";
const POINTS = [
  ["GENERAL_CONSULT_1", "General consultation room 1", "Salle de consultation générale 1", "General medicine"],
  ["GENERAL_CONSULT_2", "General consultation room 2", "Salle de consultation générale 2", "General medicine"],
  ["EMERGENCY_CONSULT", "Emergency consultation", "Consultation des urgences", "Emergency"],
  ["PAEDIATRIC_CONSULT", "Paediatric consultation", "Consultation de pédiatrie", "Paediatrics"],
];
// point code -> personas assigned as DOCTOR / NURSE
// The job accounts (init/job-accounts.catalog) work at the same points as the accounts they are built from.
const STAFF = {GENERAL_CONSULT_1: [["clinician", "DOCTOR"], ["triagenurse", "NURSE"], ["jobdoctor", "DOCTOR"], ["jobtriagenurse", "NURSE"], ["jobnurse", "NURSE"]], GENERAL_CONSULT_2: [["prescriber", "DOCTOR"], ["jobdoctor2", "DOCTOR"], ["jobnurse2", "NURSE"]],
  EMERGENCY_CONSULT: [["clinician", "DOCTOR"], ["triagenurse", "NURSE"], ["jobdoctor", "DOCTOR"], ["jobtriagenurse", "NURSE"]], PAEDIATRIC_CONSULT: [["prescriber", "DOCTOR"], ["jobspecialistdoctor", "DOCTOR"]]};
// The doctors of the demo sign-ins for hospital titles work in the room their line names; a room of their own is made only where the sign-in exists.
const TITLE_POINTS = {
  GYNAECOLOGY_CONSULT: ["Gynaecology consultation", "Consultation de gynécologie", "Gynaecology and obstetrics"], CARDIOLOGY_CONSULT: ["Cardiology consultation", "Consultation de cardiologie", "Cardiology"],
  DERMATOLOGY_CONSULT: ["Dermatology consultation", "Consultation de dermatologie", "Dermatology"], RHEUMATOLOGY_CONSULT: ["Rheumatology consultation", "Consultation de rhumatologie", "Rheumatology"],
  DENTAL_CONSULT: ["Dental consultation", "Consultation dentaire", "Dental care"],
};
for (const line of readFileSync(new URL("../init/demo-titles.catalog", import.meta.url), "utf8").split(/\r?\n/)) {
  const [persona, , , , , , room] = line.split("|");
  if (line.startsWith("#") || !room || !await signIn(persona).then(() => true, () => false)) continue;
  if (TITLE_POINTS[room] && !POINTS.some(p => p[0] === room)) POINTS.push([room, ...TITLE_POINTS[room]]);
  (STAFF[room] ??= []).push([persona, "DOCTOR"]);
}
let failed = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
async function step(name, fn) { try { console.log(`${name}: ${await fn()}`); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); } }

const admin = await signIn("orgeditor");
const list = async () => must(await admin.get(base + "points"), "list points").points;
for (const [code, nameEn, nameFr, department] of POINTS) {
  await step(`point ${code}`, async () => {
    if ((await list()).some(p => p.code === code)) return "already present";
    must(await admin.post(base + "points", {commandId: randomUUID(), code, nameEn, nameFr, department}), "create");
    return "created";
  });
}
const names = new Map(must(await admin.get(base + "points/staff-candidates"), "staff register").practitioners.map(p => [p.practitionerId, p.displayName]));
for (const [code, people] of Object.entries(STAFF)) for (const [persona, role] of people) {
  await step(`assign ${persona} (${role}) to ${code}`, async () => {
    const point = (await list()).find(p => p.code === code), who = await signIn(persona);
    if (!point) throw new Error("point missing");
    if (point.staff.some(s => s.staffId === who.actorId && s.role === role)) return "already assigned";
    must(await admin.post(base + `points/${point.pointId}/staff`, {staffId: who.actorId, role, displayName: names.get(who.actorId) ?? `${persona[0].toUpperCase()}${persona.slice(1)}`}), "assign");
    return "assigned";
  });
}
const patients = (process.env.PATIENTS || "").split(",").filter(Boolean);
if (patients.length) {
  const nurse = await signIn("triagenurse"), points = await list();
  const targets = ["GENERAL_CONSULT_1", "EMERGENCY_CONSULT"].map(c => points.find(p => p.code === c)).filter(Boolean);
  let i = 0;
  for (const patientId of patients) {
    const point = targets[i++ % targets.length];
    await step(`queue ${patientId} at ${point.code}`, async () => {
      const r = await nurse.post(base + "queue", {patientId, source: "REGISTRATION", pointId: point.pointId});
      if (!r.ok) throw new Error(`HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
      return r.status === 202 ? `held by the service (${r.data.state})` : `${r.data.created ? "queued" : "already queued"} (${r.data.state})`;
    });
  }
}
console.log(failed ? `${failed} step(s) failed` : "consultation points in force");
process.exit(failed ? 1 : 0);
