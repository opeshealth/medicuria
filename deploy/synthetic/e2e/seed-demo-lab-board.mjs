// SYNTHETIC DEMO ONLY. Puts the laboratory drawing's sample board into the demo: the same tests, priorities, steps and results, placed through the same
// routes the laboratory screens call (doctor orders; technician accepts, collects, receives, enters; another technician receives; a second person verifies and releases). The tests are
// added to the catalogue through propose + second-person approval. Patients are the demo's own care-scope patients (their names are not changed).
// An outpatient pays first, so the tests need their prices: run seed-demo-charge-tariff.mjs again after this script added the tests, then this script once more.
// Run: node deploy/synthetic/e2e/seed-demo-lab-board.mjs
import {createHash,randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";
import pay from "../../../tests/helpers/pay-at-cashier.cjs";
const TAG = process.env.TAG || "board-1";
const sid = (...p) => { const h = createHash("sha1").update("lab-board|" + TAG + "|" + p.join("|")).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const lab = "/api/lab/proxy/", SOURCE = "Invented values, not for clinical use";
const show = r => `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`;
const [doctor, tech, verifier, maker, checker] = [await signIn("clinician"), await signIn("labtech"), await signIn("labverifier"), await signIn("labconfigmaker"), await signIn("labconfigchecker")];
const receiver = await signIn("labreceiver"), cashier = await signIn("cashier");

// test: [name, specimen, analytes: [code, unit (null = text), low, high, criticalLow, criticalHigh]]
const TESTS = {
  FBC: ["Full blood count", "BLOOD", [["HB", "g/dL", "12.0", "17.0", "7.0", "20.0"]]], CRP: ["C-reactive protein", "SERUM", [["CRP", "mg/L", "0", "5"]]],
  RBS: ["Random blood sugar", "BLOOD", [["GLU", "mmol/L", "3.9", "7.8", "2.5", "25.0"]]], HBA1C: ["Glycated haemoglobin", "BLOOD", [["HBA1C", "%", "4.0", "5.6"]]],
  LFT: ["Liver function tests", "SERUM", [["ALT", "U/L", "0", "40"]]], UE: ["Urea and electrolytes", "SERUM", [["K", "mmol/L", "3.5", "5.1", "2.8", "6.5"]]],
  MAL: ["Malaria test", "BLOOD", [["PARASITES", null]]], HIV: ["HIV screening", "BLOOD", [["HIV", null]]], CD4: ["CD4 count", "BLOOD", [["CD4", "cells/uL", "500", "1500", "200"]]],
  UA: ["Urinalysis", "URINE", [["PROTEIN", null]]], HB: ["Haemoglobin", "BLOOD", [["HB", "g/dL", "12.0", "17.0", "7.0", "20.0"]]],
  CREA: ["Creatinine", "SERUM", [["CREA", "umol/L", "45", "110"]]], K: ["Potassium", "SERUM", [["K", "mmol/L", "3.5", "5.1", "2.8", "6.5"]]],
};
async function setting(kind, body) {
  const list = (await maker.get(lab + "config/" + kind)).data?.versions ?? [];
  const same = list.filter(x => x.testCode === body.testCode && (x.analyteCode ?? "") === (body.analyteCode ?? "") && (x.unit ?? "") === (body.unit ?? ""));
  const oldWords = x => /SYNTHETIC/.test(x.display ?? ""); // a name with the old marker is replaced by a new version
  if (same.some(x => x.status === "ACTIVE" && !oldWords(x))) return;
  let id = same.find(x => x.status === "PROPOSED" && !oldWords(x))?.configId;
  if (!id) { const made = await maker.post(lab + "config/" + kind, {commandId: randomUUID(), ...body, sourceRef: SOURCE}); if (!made.ok) return console.log(`${kind} ${body.testCode} propose: ${show(made)}`); id = made.data.id; }
  const done = await checker.post(lab + `config/versions/${id}/review`, {commandId: randomUUID(), decision: "ACTIVATE"});
  if (!done.ok) console.log(`${kind} ${body.testCode} approve: ${show(done)}`);
}
for (const [code, [name, specimen, analytes]] of Object.entries(TESTS)) {
  await setting("TEST", {testCode: code, display: name, terminologySystem: "urn:medicuria:synthetic", terminologyCode: code, specimenTypeCode: specimen, requiredAnalytes: analytes.map(a => a[0])});
  for (const [analyte, unit, lower, upper, critLow, critHigh] of analytes) if (unit) {
    const base = {testCode: code, analyteCode: analyte, unit};
    await setting("REFERENCE_INTERVAL", {...base, lowerBound: lower, upperBound: upper});
    if (critLow || critHigh) await setting("CRITICAL_LIMIT", {...base, ...(critLow ? {lowerBound: critLow} : {}), ...(critHigh ? {upperBound: critHigh} : {})});
  }
}

// Care-scope patients with an open visit: those the demo's laboratory orders already belong to.
const found = new Set((process.env.PATIENTS || "").split(",").filter(Boolean));
for (const w of (await tech.get(lab + "worklist")).data?.specimens ?? []) {
  const patient = w.patientId ?? (await tech.get(lab + "orders/" + w.orderId)).data?.patientId;
  if (patient) found.add(patient);
}
const visits = [];
for (const patient of found) {
  const w = await doctor.get(`/api/beds/proxy/encounter-worklist-patient/${patient}`);
  const open = (w.data?.items ?? []).find(i => (i.stage ?? i.status) === "ACTIVE");
  if (open) visits.push({patient, encounter: open.encounterId});
}
console.log(`care-scope patients with an open visit: ${visits.length} (of ${found.size})`);
if (!visits.length) process.exit(1);

const ORDER = ["REQUESTED", "ACCEPTED", "COLLECTED", "RECEIVED", "ENTERED", "VERIFIED", "REPORTED"];
const BOARD = [
  [["FBC", "CRP"], "URGENT", "RECEIVED"], [["RBS", "HBA1C"], "ROUTINE", "ENTERED", {GLU: "5.6", HBA1C: "5.1"}], [["LFT", "UE"], "ROUTINE", "RECEIVED"],
  [["MAL", "FBC"], "URGENT", "COLLECTED"], [["HIV", "CD4"], "STAT", "ENTERED", {HIV: "Non-reactive", CD4: "812"}], [["UA"], "ROUTINE", "ACCEPTED"],
  [["HB"], "STAT", "ACCEPTED"], [["CREA"], "URGENT", "REQUESTED"], [["K"], "URGENT", "VERIFIED", {K: "6.8"}],
  [["FBC"], "ROUTINE", "REPORTED", {HB: "13.4"}], [["LFT"], "ROUTINE", "REPORTED", {ALT: "92"}], [["MAL"], "ROUTINE", "REPORTED", {PARASITES: "Positive"}],
];
let stopped = 0;
for (const [k, [tests, priority, target, values = {}]] of BOARD.entries()) {
  const v = visits[k % visits.length], at = ORDER.indexOf(target);
  let why = "";
  // An outpatient pays before the sample is taken: held for that, the cashier takes the payment and the step is asked again.
  const step = async (name, who, path, body, part = "") => {
    if (why) return null;
    const command = {commandId: sid(k, name, path, part), ...body};
    const {answer: r} = await pay.afterPayment(() => who.post(lab + path, command), cashier, v.patient);
    if (!r.ok) { why = `${name}: ${show(r)}`; return null; }
    return r.data;
  };
  const id = (await step("order", doctor, "orders", {patientId: v.patient, encounterId: v.encounter, priority, tests, indication: "Request entered at set-up, not a clinical indication"}))?.id;
  const read = async () => (await tech.get(lab + "orders/" + id)).data;
  if (id && at >= 1 && (await read())?.status === "REQUESTED") await step("accept", tech, `orders/${id}/accept`, {});
  const specimens = id && at >= 2 ? (await read()).specimens ?? [] : [];
  // A second run resumes: a specimen already collected or received is left as it is. A different person receives than the one who collected.
  for (const s of specimens) if (!["COLLECTED", "RECEIVED"].includes(s.status)) await step("collect", tech, `specimens/${s.specimenId}/collect`, {identifiersVerified: ["NAME", "BIRTH_DATE"], labelReadback: s.accessionNo, containerCode: "SYNTH-TUBE", collectedAt: new Date().toISOString()});
  if (at >= 3) for (const s of specimens) if (s.status !== "RECEIVED") await step("receive", receiver, `specimens/${s.specimenId}/receive`, {labelReadback: s.accessionNo, conditionAcceptable: true});
  if (at >= 4) for (const t of tests) for (const [analyte, unit] of TESTS[t][2]) {
    const s = specimens.find(x => x.specimenTypeCode === TESTS[t][1]) ?? specimens[0];
    if (s) await step("enter", tech, `specimens/${s.specimenId}/results`, {testCode: t, analyteCode: analyte, valueKind: unit ? "QUANTITY" : "TEXT", value: values[analyte], ...(unit ? {unit} : {}), observedAt: new Date().toISOString()}, t + analyte);
  }
  if (at >= 5 && !why) for (const r of (await tech.get(lab + `orders/${id}/results`)).data?.results ?? []) await step("verify", verifier, `results/${r.resultId}/verifications`, {decision: "VERIFIED"}, r.resultId);
  if (at >= 6) await step("release", verifier, `orders/${id}/report`, {});
  if (why) stopped++;
  console.log(`${tests.join("+")} ${priority} -> ${target}: ${why || "reached"} ${id ?? ""}`);
}
console.log(stopped ? `${stopped} order(s) stopped at a refusal` : "laboratory board placed");
process.exit(stopped ? 1 : 0);
