// SYNTHETIC DEMO ONLY. Records the hospital's configuration nodes (M29: the hospital and its main departments) through the app's own BFF route:
// the organisation administrator (orgeditor) creates each node as a draft, a different person (orgreviewer) reviews it and then tries to publish it.
// Publishing needs the service's own impact approval evidence: where the service refuses, the refusal is printed and the node stays REVIEWED.
// No database writes. Re-runnable: a node whose key already exists is not created again. Run: node deploy/synthetic/e2e/seed-demo-facility-nodes.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const ROOT = "PADRE-PIO-HOSPITAL";
const NODES = [[ROOT, "Padre Pio Hospital", "Hospital (root of the configuration tree)", null],
  ["PPH-OUTPATIENT", "Outpatient consultations", "General and paediatric consultation points", ROOT], ["PPH-EMERGENCY", "Emergency", "Emergency reception and triage", ROOT],
  ["PPH-WARDS", "Inpatient wards", "Medical and surgical wards", ROOT], ["PPH-LABORATORY", "Laboratory", "Specimen collection and analysis", ROOT],
  ["PPH-IMAGING", "Imaging", "X-ray and ultrasound", ROOT], ["PPH-PHARMACY", "Pharmacy", "Dispensing and stock", ROOT], ["PPH-BILLING", "Cashier and billing", "Payments and invoices", ROOT]];
const editor = await signIn("orgeditor"), reviewer = await signIn("orgreviewer"), B = "/api/operations/proxy/M29/";
const refusal = r => `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`;
let failed = 0;
const tree = async () => (await editor.get(B + "hierarchy")).data?.nodes ?? [];
for (const [key, title, description, parent] of NODES) {
  let node = (await tree()).find(n => n.key === key), note = "already recorded";
  if (!node) {
    const made = await editor.post(B + "items", {recordType: "CONFIGURATION", commandId: randomUUID(), fields: {title, locationRef: key, schemaVersion: "1", description, ...(parent ? {parentRef: parent} : {}),
      changeImpact: "Initial hospital configuration node for the demonstration stack", effectiveAt: new Date(Date.now() + 3600000).toISOString()}});
    if (!made.ok) { failed++; console.log(`${key}: create REFUSED ${refusal(made)}`); continue; }
    node = {id: made.data.id, status: made.data.status, version: made.data.version}; note = "created";
  }
  if (node.status === "DRAFT") {
    const r = await reviewer.post(B + `items/${node.id}/transitions`, {action: "REVIEW", expectedVersion: node.version, fields: {}, commandId: randomUUID()});
    if (r.ok) { node = {id: node.id, status: r.data.status, version: r.data.version}; note += ", reviewed by orgreviewer"; } else { failed++; note += `, review REFUSED ${refusal(r)}`; }
  }
  if (node.status === "REVIEWED") {
    const r = await reviewer.post(B + `items/${node.id}/transitions`, {action: "PUBLISH", expectedVersion: node.version, fields: {}, commandId: randomUUID()});
    if (r.ok) { node.status = r.data.status; note += ", published"; } else note += `, publish REFUSED ${refusal(r)}`;
  }
  console.log(`${key} (${title}): ${note}; status ${node.status}`);
}
console.log(failed ? `${failed} step(s) failed` : "configuration nodes recorded");
process.exit(failed ? 1 : 0);
