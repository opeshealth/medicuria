// SYNTHETIC DEMO ONLY. Proves the three order flows end to end, as the real job accounts and through the same BFF routes the screens call:
//   1. the doctor prescribes in one action            -> the pharmacist sees the prescription in the pharmacy queue
//   2. the doctor orders a laboratory test             -> the laboratory sees the order with its specimen ready to collect (no Accept click)
//   3. the doctor requests an imaging examination      -> the radiographer sees it on the acquisition list (no appointment needed)
// Nothing is bypassed: a refusal is printed with its code and that flow is reported as NOT reached. No database writes. Every value is invented.
// Run: PATIENT_ID=<care-scope patient> node deploy/synthetic/e2e/prove-order-flows.mjs   (DOCTOR=jobdoctor by default; FLOWS=rx,lab,img)
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";
import {sendToPharmacy} from "../../../apps/web/lib/medication/send-to-pharmacy.mjs";

const UNITS = "urn:synthetic-demo:units", ROUTES = "urn:synthetic-demo:routes", FREQ = "urn:synthetic-demo:frequencies";
const rowsOf = d => Array.isArray(d) ? d : (d?.items ?? d?.rows ?? d?.orders ?? d?.specimens ?? []);
const refusal = r => `HTTP ${r.status} ${JSON.stringify(r.data ?? "").slice(0, 220)}`;
const flows = new Set((process.env.FLOWS || "rx,lab,img").split(","));
const results = [];
const report = (flow, ok, detail) => { results.push(ok); console.log(`${ok ? "REACHED " : "NOT REACHED"} ${flow}: ${detail}`); };
const until = async (probe, seconds = 60) => { for (let i = 0; i < seconds / 2; i++) { const v = await probe(); if (v) return v; await new Promise(r => setTimeout(r, 2000)); } return null; };

const patientId = process.env.PATIENT_ID;
if (!patientId) { console.log("set PATIENT_ID to a patient in the doctor's care scope"); process.exit(1); }
const doctor = await signIn(process.env.DOCTOR || "jobdoctor");
const visit = rowsOf((await doctor.get(`/api/beds/proxy/encounter-worklist-patient/${patientId}`)).data).find(i => (i.stage ?? i.status) === "ACTIVE");
if (!visit) { console.log("the doctor has no open visit for this patient"); process.exit(1); }
const encounterId = visit.encounterId;

if (flows.has("rx")) {
  const med = "/api/medication/proxy/";
  const entries = rowsOf((await doctor.get("/api/content/proxy/formulary?status=APPROVED&size=100&q=SYNTH")).data);
  const entry = entries.find(e => /PARACETAMOL/i.test(JSON.stringify(e))) ?? entries[0];
  if (!entry) report("prescription -> pharmacy", false, "no approved formulary entry");
  else {
    const draft = await doctor.post(med + "draft", {commandId: randomUUID(), patientId, encounterId, formularyEntryId: entry.id, formularyVersion: entry.versionNo ?? entry.version ?? 1, priority: "routine",
      dose: {value: "500", unitSystem: UNITS, unitCode: "MG"}, route: {system: ROUTES, code: "ORAL"}, frequency: {system: FREQ, code: "THREE_TIMES_DAILY"}, asNeeded: false,
      duration: {value: "3", unitSystem: UNITS, unitCode: "DAY"}, dispenseQuantity: {value: "9", unitSystem: UNITS, unitCode: "UNIT"}, indicationText: "SYNTHETIC order-flow proof - not a clinical indication"});
    const orderId = draft.data?.orderId ?? draft.data?.id;
    if (!draft.ok || !orderId) report("prescription -> pharmacy", false, "draft refused: " + refusal(draft));
    else {
      // The same helper the consultation drawer calls after saving the draft.
      const call = async (method, route, body) => { const r = method === "GET" ? await doctor.get(med + route) : await doctor.post(med + route, body); return {ok: r.ok, status: r.status, data: r.data, error: r.data?.code ?? r.data?.error}; };
      const sent = await sendToPharmacy(call, orderId, randomUUID());
      if (!sent.sent) report("prescription -> pharmacy", false, `order ${orderId} stayed a draft: ${sent.reason}`);
      else {
        const pharmacist = await signIn(process.env.PHARMACIST || "jobpharmacist");
        const seen = await until(async () => rowsOf((await pharmacist.get("/api/pharmacy/proxy/queue")).data).find(q => String(q.orderRef ?? q.order_ref).toLowerCase() === String(orderId).toLowerCase()));
        report("prescription -> pharmacy", !!seen, seen ? `order ${orderId} is in the pharmacist's queue` : `order ${orderId} was authorised but did not appear in the pharmacy queue within 60 s`);
      }
    }
  }
}

if (flows.has("lab")) {
  const lab = "/api/lab/proxy/";
  const made = await doctor.post(lab + "orders", {commandId: randomUUID(), patientId, encounterId, priority: "ROUTINE", tests: [process.env.LAB_TEST || "SYNTH-HB"], indication: "SYNTHETIC order-flow proof"});
  const id = made.data?.id ?? made.data?.orderId;
  if (!made.ok || !id) report("laboratory order -> laboratory", false, "order refused: " + refusal(made));
  else {
    const tech = await signIn(process.env.LABTECH || "joblaboratoryscientist");
    const order = (await tech.get(lab + "orders/" + id)).data;
    const waiting = (order?.specimens ?? []).filter(s => s.status === "AWAITING_COLLECTION");
    report("laboratory order -> laboratory", order?.status === "ACCEPTED" && waiting.length > 0,
      `order ${id} is ${order?.status ?? "not visible to the laboratory"} with ${waiting.length} specimen(s) ready to collect`);
  }
}

if (flows.has("img")) {
  const img = "/api/imaging/proxy/";
  // The doctor answers every question of the hospital's screening protocol, as the order form requires ("No" is a SYNTHETIC answer).
  const protocol = rowsOf((await doctor.get(img + "config/screening-protocols")).data).find(x => x.configKey === "DX" && x.status === "ACTIVE");
  const codes = Array.isArray(protocol?.content?.questions) ? protocol.content.questions.map((q, i) => typeof q === "string" ? q : q?.code ?? "Q" + (i + 1)) : Object.keys(protocol?.content ?? {});
  const made = await doctor.post(img + "requests", {commandId: randomUUID(), patientId, encounterId, procedureSystem: "LOCAL", procedureCode: "SYN-CXR", procedureDisplay: "SYNTHETIC Chest X-ray",
    modalityCode: "DX", priority: "ROUTINE", indication: "SYNTHETIC order-flow proof", contrastRequired: false, screeningOutcome: "CLEARED", screeningAnswers: Object.fromEntries(codes.map(c => [c, "No"]))});
  const id = made.data?.requestId ?? made.data?.id;
  if (!made.ok || !id) report("imaging request -> radiographer", false, "request refused: " + refusal(made));
  else {
    const radiographer = await signIn(process.env.RADIOGRAPHER || "jobradiographer");
    const list = await radiographer.get(img + "worklists/acquisition");
    const seen = rowsOf(list.data?.rows ?? list.data).find(r => String(r.requestId).toLowerCase() === String(id).toLowerCase());
    report("imaging request -> radiographer", !!seen, seen ? `request ${id} is on the radiographer's acquisition list` : `request ${id} is not on the acquisition list (${list.ok ? "listed " + rowsOf(list.data?.rows ?? list.data).length : refusal(list)})`);
  }
}
process.exit(results.length && results.every(Boolean) ? 0 : 1);
