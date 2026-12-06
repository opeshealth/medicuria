// SYNTHETIC DEMO ONLY. Records the demo dataset's allergy rows (medicuria_demo_v4.allergies, read from a JSON export) through the allergy
// screen's own BFF route, as the doctor persona, source EXTERNAL_RECORD. Only rows the dataset holds are recorded: a patient with no allergy row
// is left with no allergy status (absence in the dataset is not "no known allergies"). Command ids derive from the row id, so reruns replay.
// Run: node deploy/synthetic/import/allergies-v4.mjs <allergies.json> <receipt.json>
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {signIn} from "../e2e/demo-session.mjs";

const [rowsFile, receiptFile] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(rowsFile, "utf8"));
const sid = (...p) => { const h = createHash("sha1").update("allergy-v4|" + p.join("|")).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const category = s => /penicil|contrast|iod/i.test(s) ? "medication" : /peanut|arachide/i.test(s) ? "food" : "environment";
const doctor = await signIn("clinician");
const out = {stage: "allergies", items: {}};
for (const r of rows) {
  const res = await doctor.post("/api/allergies/proxy/record/" + r.patient_id, {commandId: sid(r.id), type: "allergy", verificationStatus: "unconfirmed",
    substance: {text: r.substance}, sourceType: "EXTERNAL_RECORD", sourceRef: "demo-dataset-v4", category: category(r.substance), clinicalStatus: r.status === "resolved" ? "resolved" : "active"});
  out.items[r.id] = {patient: r.patient_id, status: res.status, ...(res.ok ? {} : {code: JSON.stringify(res.data).slice(0, 160)})};
}
const all = Object.values(out.items);
out.summary = {rows: all.length, recorded: all.filter(x => x.status < 300).length, refused: all.filter(x => x.status >= 300).reduce((a, x) => { a[x.status + " " + (x.code ?? "")] = (a[x.status + " " + (x.code ?? "")] ?? 0) + 1; return a; }, {})};
writeFileSync(receiptFile, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.summary, null, 1));
