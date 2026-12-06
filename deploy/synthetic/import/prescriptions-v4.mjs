// SYNTHETIC DEMO ONLY. Brings the demo dataset's open prescriptions (medicuria_demo_v4, fixture rows read from /ds/prescriptions.json) into the
// platform through the same BFF routes the prescribing screen uses: the doctor persona drafts and assesses, a different authorizer persona
// checks and authorizes. Nothing is bypassed; a refusal is recorded in the receipt with its code and that prescription stops there.
// The importer never records an allergy status for a patient: the safety assessment needs one, so a patient without it stays at DRAFT.
// Command ids are derived from the fixture row id, so a rerun replays instead of duplicating.
// Run: node deploy/synthetic/import/prescriptions-v4.mjs <prescriptions.json> <formulary-ids.json> <receipt.json>   (env LIMIT=n for a trial)
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync, existsSync} from "node:fs";
import {signIn} from "../e2e/demo-session.mjs";

const [rowsFile, idsFile, receiptFile] = process.argv.slice(2);
if (!rowsFile || !idsFile || !receiptFile) throw new Error("usage: prescriptions-v4.mjs <prescriptions.json> <formulary-ids.json> <receipt.json>");
const rows = JSON.parse(readFileSync(rowsFile, "utf8")).slice(0, Number(process.env.LIMIT || 1e9));
const entryOf = JSON.parse(readFileSync(idsFile, "utf8"));   // formulary code -> entry id
const receipt = existsSync(receiptFile) ? JSON.parse(readFileSync(receiptFile, "utf8")) : {dataset: "MEDICURIA_Demo_Dataset_v4_500", stage: "prescriptions", items: {}};
const UNITS = "urn:synthetic-demo:units", ROUTES = "urn:synthetic-demo:routes", FREQ = "urn:synthetic-demo:frequencies";
const FREQUENCY = {1: "ONCE_DAILY", 2: "TWICE_DAILY", 3: "THREE_TIMES_DAILY"};
const sid = (...p) => { const h = createHash("sha1").update("rx-v4|" + p.join("|")).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };

const doctor = await signIn("clinician"), authorizer = await signIn("medauthorizer"), med = "/api/medication/proxy/";
const save = () => writeFileSync(receiptFile, JSON.stringify(receipt, null, 1));
for (const r of rows) {
  const rec = receipt.items[r.item_id] ??= {patient: r.patient_id, encounter: r.encounter_id, drug: r.code, steps: []};
  if (rec.done) continue;
  rec.steps = [];
  const step = (name, res) => { rec.steps.push({step: name, status: res.status, ...(res.ok ? {} : {code: res.data?.code ?? res.data?.title ?? JSON.stringify(res.data).slice(0, 120)})}); return res.ok; };
  try {
    const entry = entryOf[r.code];
    if (!entry) { rec.stopped = "no formulary entry"; continue; }
    const frequency = FREQUENCY[r.frequency_per_day];
    if (!frequency) { rec.stopped = "frequency not in demo terminology"; continue; }
    const draft = await doctor.post(med + "draft", {
      commandId: sid(r.item_id, "draft"), patientId: r.patient_id, encounterId: r.encounter_id, formularyEntryId: entry.toLowerCase(), formularyVersion: 1, priority: "routine",
      dose: {value: String(Number(r.dose_quantity)), unitSystem: UNITS, unitCode: "UNIT"}, route: {system: ROUTES, code: "ORAL"}, frequency: {system: FREQ, code: frequency},
      asNeeded: r.as_needed, duration: {value: String(r.duration_days), unitSystem: UNITS, unitCode: "DAY"}, dispenseQuantity: {value: String(Number(r.quantity)), unitSystem: UNITS, unitCode: "UNIT"},
      indicationText: "Demo dataset prescription - imported, not a clinical indication"});
    if (!step("draft", draft)) { rec.stopped = "draft"; continue; }
    const orderId = draft.data.orderId ?? draft.data.id; rec.order = orderId;
    let d = (await doctor.get(med + "detail/" + orderId)).data;
    if (!step("assess", await doctor.post(med + "assess/" + orderId, {commandId: sid(r.item_id, "assess"), ifVersion: d.version}))) { rec.stopped = "assess"; continue; }
    d = (await authorizer.get(med + "detail/" + orderId)).data;
    if (!step("check", await authorizer.post(med + "check/" + orderId, {commandId: sid(r.item_id, "check"), ifVersion: d.version}))) { rec.stopped = "check"; continue; }
    d = (await authorizer.get(med + "detail/" + orderId)).data;
    if (!step("authorize", await authorizer.post(med + "authorize/" + orderId, {commandId: sid(r.item_id, "authorize"), ifVersion: d.version, basisRevision: d.assessedRevision ?? d.currentRevision}))) { rec.stopped = "authorize"; continue; }
    rec.done = true; delete rec.stopped;
  } catch (e) { rec.stopped = "error " + e.message; }
  finally { save(); }
}
const all = Object.values(receipt.items);
receipt.summary = {rows: all.length, authorized: all.filter(x => x.done).length,
  stoppedAt: all.filter(x => x.stopped).reduce((a, x) => { const s = x.steps.at(-1); const k = x.stopped + (s && !x.done ? ` ${s.status} ${s.code ?? ""}` : ""); a[k] = (a[k] ?? 0) + 1; return a; }, {}), finishedAt: new Date().toISOString()};
save();
console.log(JSON.stringify(receipt.summary, null, 1));
