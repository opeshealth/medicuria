// SYNTHETIC DEMO ONLY. Places imaging requests for the care-scope patients named in PATIENTS, through the same BFF routes the imaging screens call: the
// doctor (clinician) requests, and for a request referred at screening the radiologist (imagingreporter) records the review decision.
// Each request stops at the stage named for it: REQUESTED (screening cleared, waiting for an appointment), REVIEW (waiting for the radiologist's screening
// review), APPROVED or DECLINED (review decided). Booking, acquisition, reporting and verification are NOT driven here: booking links a scheduling
// appointment of the same patient, which needs an identity proof the registry issues only for patients registered through the application.
// Nothing is bypassed: a refusal is printed with its code. No database writes. Every value is invented (SYNTHETIC). Each run places NEW requests.
// Run: PATIENTS=id,id node deploy/synthetic/e2e/seed-demo-imaging-requests.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const doctor = await signIn("clinician"), reviewer = await signIn("imagingreporter"), img = "/api/imaging/proxy/";
const visits = [];
for (const p of (process.env.PATIENTS || "").split(",").filter(Boolean)) {
  const w = await doctor.get(`/api/beds/proxy/encounter-worklist-patient/${p}`);
  const open = (w.data?.items ?? []).find(i => (i.stage ?? i.status) === "ACTIVE");
  if (open) visits.push({patient: p, encounter: open.encounterId});
}
if (!visits.length) { console.log("no open visit in the care scope (set PATIENTS=id,id)"); process.exit(1); }
// procedure code, name, modality, priority, target stage
const PLAN = [
  ["SYN-CXR", "Chest X-ray", "DX", "ROUTINE", "REQUESTED"], ["SYN-US", "Abdominal ultrasound", "US", "ROUTINE", "REQUESTED"],
  ["SYN-CXR", "Chest X-ray", "DX", "STAT", "REQUESTED"], ["SYN-US", "Abdominal ultrasound", "US", "URGENT", "REQUESTED"],
  ["SYN-CXR", "Chest X-ray", "DX", "ROUTINE", "REVIEW"], ["SYN-US", "Abdominal ultrasound", "US", "ROUTINE", "REVIEW"],
  ["SYN-CXR", "Chest X-ray", "DX", "URGENT", "REVIEW"],
  ["SYN-US", "Abdominal ultrasound", "US", "ROUTINE", "APPROVED"], ["SYN-CXR", "Chest X-ray", "DX", "ROUTINE", "APPROVED"],
  ["SYN-CXR", "Chest X-ray", "DX", "ROUTINE", "DECLINED"],
].slice(0, Number(process.env.LIMIT || 1e9));
// The doctor answers every question of the hospital's screening protocol, as the order form requires ("NO" is an invented answer).
const protocols = (await doctor.get(img + "config/screening-protocols")).data?.items ?? [];
const answers = modality => Object.fromEntries((protocols.find(p => p.configKey === modality && p.status === "ACTIVE")?.content?.questions ?? []).map((q, i) => [q?.code ?? "Q" + (i + 1), "NO"]));
const refusal = r => `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`;
let stopped = 0, n = 0;
for (const [code, display, modality, priority, target] of PLAN) {
  const v = visits[n++ % visits.length];
  let why = "";
  const made = await doctor.post(img + "requests", {commandId: randomUUID(), patientId: v.patient, encounterId: v.encounter, procedureSystem: "LOCAL", procedureCode: code, procedureDisplay: display,
    modalityCode: modality, priority, indication: "Request entered at set-up, not a clinical indication", contrastRequired: false, screeningOutcome: target === "REQUESTED" ? "CLEARED" : "REFERRED_TO_REVIEWER", screeningAnswers: answers(modality)});
  if (!made.ok) why = "request as clinician: " + refusal(made);
  const id = made.data?.requestId;
  if (id && (target === "APPROVED" || target === "DECLINED")) {
    const r = await reviewer.post(img + `requests/${id}/screening-review`, {commandId: randomUUID(), decision: target, reasonCode: target === "APPROVED" ? "SYNTHETIC_SAFE_TO_PROCEED" : "SYNTHETIC_NOT_INDICATED"});
    if (!r.ok) why = "screening review as imagingreporter: " + refusal(r);
  }
  if (why) stopped++;
  console.log(`${display} ${priority} for ${v.patient.slice(0, 8)} -> ${target}: ${why ? "STOPPED: " + why : "reached"} ${id ?? ""}`);
}
console.log(stopped ? `${stopped} request(s) stopped at a refusal` : "imaging demo requests placed");
process.exit(stopped ? 1 : 0);
