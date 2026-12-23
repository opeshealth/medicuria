// SYNTHETIC DEMO ONLY. Places laboratory orders for the patients in the demo care scope and walks each one to a chosen stage, as the real roles and through
// the same BFF routes the laboratory screens call: the doctor (clinician) orders, the technician (labtech) accepts, collects, receives and enters results,
// a different person (labverifier) verifies. Nothing is bypassed: a refused step is printed with its code and that order stops there. No database writes.
// Every value is invented (SYNTHETIC): not a clinical result. Each run places NEW orders (a tag keeps command ids unique per run).
// Run: node deploy/synthetic/e2e/seed-demo-lab-orders.mjs   (env PATIENTS=id,id is required: the care-scope patients; STAGES=REPORTED,... and LIMIT=n for a trial)
import {createHash} from "node:crypto";
import {signIn} from "./demo-session.mjs";
import pay from "../../../tests/helpers/pay-at-cashier.cjs";

const TAG = process.env.TAG || new Date().toISOString();
const sid = (...p) => { const h = createHash("sha1").update("lab-demo|" + TAG + "|" + p.join("|")).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const doctor = await signIn("clinician"), tech = await signIn("labtech"), verifier = await signIn("labverifier"), cashier = await signIn("cashier");
const lab = "/api/lab/proxy/";
// The doctor's own open visits: only patients in the care scope answer.
const scope = (process.env.PATIENTS || "").split(",").filter(Boolean);
const visits = [];
for (const p of scope) {
  const w = await doctor.get(`/api/beds/proxy/encounter-worklist-patient/${p}`);
  const open = (w.data?.items ?? []).find(i => (i.stage ?? i.status) === "ACTIVE");
  if (open) visits.push({patient: p, encounter: open.encounterId});
}
if (!visits.length) { console.log("no open visit in the care scope (set PATIENTS=id,id)"); process.exit(1); }
// stage, tests, priority, values (analyte -> value)
const NORMAL = {GLU: "5.1", HB: "13.4"}, HIGH = {GLU: "9.8", HB: "10.9"}, CRITICAL = {GLU: "27.5", HB: "5.9"};
const PLAN = [
  ["REQUESTED", ["SYNTH-GLU"], "ROUTINE"], ["REQUESTED", ["SYNTH-HB"], "URGENT"], ["REQUESTED", ["SYNTH-GLU", "SYNTH-HB"], "ROUTINE"],
  ["ACCEPTED", ["SYNTH-HB"], "ROUTINE"], ["ACCEPTED", ["SYNTH-GLU"], "STAT"], ["ACCEPTED", ["SYNTH-GLU", "SYNTH-HB"], "URGENT"],
  ["COLLECTED", ["SYNTH-GLU"], "ROUTINE"], ["COLLECTED", ["SYNTH-HB"], "URGENT"],
  ["RECEIVED", ["SYNTH-GLU"], "STAT"], ["RECEIVED", ["SYNTH-HB"], "ROUTINE"], ["RECEIVED", ["SYNTH-GLU", "SYNTH-HB"], "ROUTINE"],
  ["ENTERED", ["SYNTH-GLU"], "ROUTINE", NORMAL], ["ENTERED", ["SYNTH-HB"], "URGENT", HIGH], ["ENTERED", ["SYNTH-GLU", "SYNTH-HB"], "ROUTINE", HIGH],
  ["VERIFIED", ["SYNTH-GLU"], "STAT", CRITICAL], ["VERIFIED", ["SYNTH-HB"], "URGENT", CRITICAL],
  ["REPORTED", ["SYNTH-GLU"], "ROUTINE", NORMAL], ["REPORTED", ["SYNTH-HB"], "ROUTINE", NORMAL],
].filter(p => !process.env.STAGES || process.env.STAGES.split(",").includes(p[0])).slice(0, Number(process.env.LIMIT || 1e9));
const ORDER = ["REQUESTED", "ACCEPTED", "COLLECTED", "RECEIVED", "ENTERED", "VERIFIED", "REPORTED"];
const UNIT = {GLU: "mmol/L", HB: "g/dL"}, ANALYTE = {"SYNTH-GLU": "GLU", "SYNTH-HB": "HB"};
const refusal = r => `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`;
let n = 0, stopped = 0;
for (const [target, tests, priority, values] of PLAN) {
  const v = visits[n % visits.length], k = String(n++), at = ORDER.indexOf(target);
  let reached = "", why = "";
  const step = async (name, who, path, body, part = "") => {
    if (why) return null;
    // An outpatient pays before the sample is taken: held for that, the cashier takes the payment and the step is asked again.
    const command = {commandId: sid(k, name, path, part), ...body};
    const {answer: r} = await pay.afterPayment(() => who.post(lab + path, command), cashier, v.patient);
    if (!r.ok) { why = `${name} as ${who.persona}: ${refusal(r)}`; return null; }
    reached = name; return r.data;
  };
  const made = await step("REQUESTED", doctor, "orders", {patientId: v.patient, encounterId: v.encounter, priority, tests, indication: "Request entered at set-up, not a clinical indication"});
  const id = made?.id;
  const read = async () => (await tech.get(lab + "orders/" + id)).data;
  // With the order-flow setting on (the default) the order is already accepted when it is placed.
  if (id && at >= 1 && (await read())?.status === "REQUESTED") await step("ACCEPTED", tech, `orders/${id}/accept`, {});
  let specimens = id && at >= 2 ? (await read()).specimens ?? [] : [];
  if (at >= 2) for (const s of specimens) await step("COLLECTED", tech, `specimens/${s.specimenId}/collect`, {identifiersVerified: ["NAME", "BIRTH_DATE"], labelReadback: s.accessionNo, containerCode: "SYNTH-TUBE", collectedAt: new Date().toISOString()});
  if (at >= 3) for (const s of specimens) await step("RECEIVED", tech, `specimens/${s.specimenId}/receive`, {labelReadback: s.accessionNo, conditionAcceptable: true});
  if (at >= 4) for (const s of specimens) for (const t of tests)
    await step("ENTERED", tech, `specimens/${s.specimenId}/results`, {testCode: t, analyteCode: ANALYTE[t], valueKind: "QUANTITY", value: values[ANALYTE[t]], unit: UNIT[ANALYTE[t]], observedAt: new Date().toISOString()}, t);
  if (at >= 5 && !why) {
    const results = (await tech.get(lab + `orders/${id}/results`)).data?.results ?? [];
    for (const r of results) await step("VERIFIED", verifier, `results/${r.resultId}/verifications`, {decision: "VERIFIED"});
  }
  if (at >= 6) await step("REPORTED", verifier, `orders/${id}/report`, {});
  if (why) stopped++;
  console.log(`order ${k} ${tests.join("+")} ${priority} -> ${target}: ${why ? `STOPPED after ${reached || "nothing"}: ${why}` : "reached"} ${id ?? ""}`);
}
console.log(stopped ? `${stopped} order(s) stopped at a refusal` : "laboratory demo orders placed");
process.exit(stopped ? 1 : 0);
