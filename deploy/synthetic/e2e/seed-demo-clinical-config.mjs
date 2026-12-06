// SYNTHETIC DEMO ONLY. Loads a small laboratory, imaging, formulary and pharmacy-stock configuration through the app's own BFF routes,
// each proposed by a maker persona and approved by a different checker persona. No database writes. Re-runnable: what is already in force is skipped.
// Every name and source says SYNTHETIC: none of these values is clinically approved. Run: node deploy/synthetic/e2e/seed-demo-clinical-config.mjs
import {randomUUID, createHash} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const SOURCE = "SYNTHETIC demo value - not clinically approved";
let failed = 0;
function must(r, what) {
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  return r.data;
}
async function step(name, fn) {
  try { console.log(`${name}: ${await fn()}`); }
  catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}

// ---- M11 laboratory
const labItems = [
  ["TEST", {testCode: "SYNTH-GLU", display: "SYNTHETIC Blood glucose", terminologySystem: "urn:medicuria:synthetic", terminologyCode: "SYNTH-GLU", specimenTypeCode: "BLOOD", requiredAnalytes: ["GLU"]}],
  ["TEST", {testCode: "SYNTH-HB", display: "SYNTHETIC Haemoglobin", terminologySystem: "urn:medicuria:synthetic", terminologyCode: "SYNTH-HB", specimenTypeCode: "BLOOD", requiredAnalytes: ["HB"]}],
  ["REFERENCE_INTERVAL", {testCode: "SYNTH-GLU", analyteCode: "GLU", unit: "mmol/L", lowerBound: "3.9", upperBound: "5.6"}],
  ["REFERENCE_INTERVAL", {testCode: "SYNTH-HB", analyteCode: "HB", unit: "g/dL", lowerBound: "12.0", upperBound: "17.0"}],
  ["CRITICAL_LIMIT", {testCode: "SYNTH-GLU", analyteCode: "GLU", unit: "mmol/L", lowerBound: "2.8", upperBound: "22.0"}],
  ["CRITICAL_LIMIT", {testCode: "SYNTH-HB", analyteCode: "HB", unit: "g/dL", lowerBound: "7.0", upperBound: "20.0"}],
  ["REJECTION_REASON", {reasonCode: "HAEMOLYSED", display: "SYNTHETIC Haemolysed specimen"}],
  ["REJECTION_REASON", {reasonCode: "INSUFFICIENT_VOLUME", display: "SYNTHETIC Insufficient volume"}],
  ["ESCALATION_TIMER", {timerSeconds: 1800, escalateToRoleCode: "ORDERING_CLINICIAN"}],
];
const labKey = (kind, v) => [kind, v.testCode ?? "", v.analyteCode ?? "", v.unit ?? "", v.reasonCode ?? ""].join("|");
async function laboratory() {
  const maker = await signIn("labconfigmaker"), checker = await signIn("labconfigchecker");
  for (const [kind, body] of labItems) {
    await step(`lab ${kind} ${body.testCode ?? body.reasonCode ?? ""}`, async () => {
      const list = must(await maker.get("/api/lab/proxy/config/" + kind), "list").versions;
      const same = list.filter(x => labKey(kind, x) === labKey(kind, body));
      if (same.some(x => x.status === "ACTIVE")) return "already in force";
      let id = same.find(x => x.status === "PROPOSED")?.configId;
      if (!id) id = must(await maker.post("/api/lab/proxy/config/" + kind, {commandId: randomUUID(), ...body, sourceRef: SOURCE}), "propose").id;
      must(await checker.post(`/api/lab/proxy/config/versions/${id}/review`, {commandId: randomUUID(), decision: "ACTIVATE"}), "activate");
      return "activated";
    });
  }
}

// ---- M12 imaging
const imagingItems = [
  ["SCREENING_PROTOCOL", "screening-protocols", "DX", {title: "SYNTHETIC X-ray screening", question1: "SYNTHETIC: Could the patient be pregnant?", source: SOURCE}],
  ["SCREENING_PROTOCOL", "screening-protocols", "US", {title: "SYNTHETIC Ultrasound screening", question1: "SYNTHETIC: Preparation instructions followed?", source: SOURCE}],
  ["REPORT_TEMPLATE", "report-templates", "DX", {title: "SYNTHETIC X-ray report", sections: "Findings, Impression, Comparison", source: SOURCE}],
  ["REPORT_TEMPLATE", "report-templates", "US", {title: "SYNTHETIC Ultrasound report", sections: "Findings, Impression, Comparison", source: SOURCE}],
  ["CRITICAL_FINDING_DEFINITION", "critical-finding-definitions", "SYNTHETIC-PNEUMOTHORAX", {title: "SYNTHETIC Pneumothorax", source: SOURCE}],
];
async function imaging() {
  const maker = await signIn("imagingconfigmaker"), checker = await signIn("imagingconfigchecker");
  for (const [kind, route, key, content] of imagingItems) {
    await step(`imaging ${kind} ${key}`, async () => {
      const same = must(await maker.get("/api/imaging/proxy/config/" + route), "list").items.filter(x => x.configKey === key);
      if (same.some(x => x.status === "ACTIVE")) return "already in force";
      let id = same.find(x => x.status === "DRAFT")?.configId;
      if (!id) id = must(await maker.post("/api/imaging/proxy/config", {commandId: randomUUID(), kind, key, content}), "draft").configId;
      must(await checker.post(`/api/imaging/proxy/config/${id}/approve`, {}), "approve");
      return "approved";
    });
  }
}

// ---- M30 formulary (code system, one published version, entries approved and activated)
const SYSTEM_URI = "urn:medicuria:synthetic:products";
const products = [
  {code: "SYNTH_PARACETAMOL", en: "SYNTHETIC Paracetamol", fr: "SYNTHETIC Paracétamol", formulation: "SYNTHETIC 500 mg tablet"},
  {code: "SYNTH_AMOXICILLIN", en: "SYNTHETIC Amoxicillin", fr: "SYNTHETIC Amoxicilline", formulation: "SYNTHETIC 500 mg capsule"},
];
async function formulary() {
  const author = await signIn("contentauthor"), clinical = await signIn("contentclinicalreviewer"), policy = await signIn("contentpolicyreviewer");
  let versionId;
  await step("formulary product code system", async () => {
    let system = must(await author.get("/api/content/proxy/code-systems?size=100"), "list").items.find(x => x.systemUri === SYSTEM_URI);
    system ??= must(await author.post("/api/content/proxy/code-systems", {systemUri: SYSTEM_URI, name: "SYNTHETIC demo products", licensingClass: "INTERNAL"}), "create");
    const versions = must(await author.get(`/api/content/proxy/code-systems/${system.id}/versions`), "versions");
    const published = (versions.items ?? versions).find(x => x.status === "PUBLISHED");
    if (published) { versionId = published.id; return "already published"; }
    const concepts = products.map(p => ({code: p.code, status: "ACTIVE", displayEn: p.en, displayFr: p.fr}));
    const canonical = [...concepts].sort((a, b) => a.code < b.code ? -1 : 1).map(c => `${c.code}|${c.status}|${c.displayEn}|${c.displayFr}|`).join("\n");
    versionId = must(await author.post(`/api/content/proxy/code-systems/${system.id}/imports`, {versionLabel: "SYNTHETIC-1", declaredChecksum: createHash("sha256").update(canonical, "utf8").digest("hex"),
      effectiveFrom: new Date(Date.now() - 60000).toISOString(), provenance: SOURCE, concepts}), "import").id;
    return "published";
  });
  if (!versionId) return;
  for (const p of products) {
    await step(`formulary entry ${p.code}`, async () => {
      const entryKey = p.code.replaceAll("_", "-");
      let entry = must(await author.get("/api/content/proxy/formulary?size=100&q=" + p.code), "list").items.find(x => x.entryKey === entryKey && ["DRAFT", "SUBMITTED", "APPROVED"].includes(x.status));
      entry ??= must(await author.post("/api/content/proxy/formulary", {entryKey, productVersionId: versionId, productCode: p.code, formulation: p.formulation, route: "ORAL",
        permittedUse: "SYNTHETIC demo use only - not clinically approved", restrictions: ["NOT_HIGH_ALERT"]}), "create");
      if (entry.status === "DRAFT") entry = must(await author.post(`/api/content/proxy/formulary/${entry.id}/submit`, {expectedVersion: entry.version}), "submit");
      if (entry.status === "SUBMITTED") entry = must(await clinical.post(`/api/content/proxy/formulary/${entry.id}/decision`, {expectedVersion: entry.version, approve: true, note: SOURCE}), "approve");
      const active = must(await policy.get("/api/content/proxy/activations?size=100&key=" + entryKey), "activations").items.find(x => x.subjectKey === entryKey && x.status === "ACTIVE");
      if (active?.subjectId === entry.id) return "already approved and active";
      must(await policy.post("/api/content/proxy/activations", {subjectType: "FORMULARY", subjectId: entry.id, expectedActiveId: active?.id ?? null}), "activate");
      return "approved and activated";
    });
  }
}

// ---- M13 pharmacy configuration and opening stock
const pharmacyItems = [
  ["MOVEMENT_REASONS", "RECEIPT", {codes: ["SYNTHETIC_OPENING_STOCK"]}],
  ["MOVEMENT_REASONS", "RETURN", {codes: ["SYNTHETIC_RETURN"]}],
  ["MOVEMENT_REASONS", "ADJUST_IN", {codes: ["SYNTHETIC_COUNT_GAIN"]}],
  ["MOVEMENT_REASONS", "ADJUST_OUT", {codes: ["SYNTHETIC_COUNT_LOSS"]}],
  ["RECIPIENT_CHECKS", "DEFAULT", {codes: ["SYNTHETIC_NAME_CHECKED", "SYNTHETIC_BIRTH_DATE_CHECKED"]}],
  ["PREPARATION_CHECKS", "DEFAULT", {codes: ["SYNTHETIC_PRODUCT_CHECKED", "SYNTHETIC_LABEL_CHECKED"]}],
  ["RELEASE_TIMING", "DEFAULT", {unconfirmedExceptionSeconds: 3600, escalationSeconds: 7200}],
  ...products.map(p => ["PRODUCT_CONTROL", p.code, {controlled: false, witnessRequired: false, maxDispenseQuantity: "100", unit: "UNIT"}]),
];
async function pharmacy() {
  const maker = await signIn("pharmtech"), checker = await signIn("pharmacychecker"), base = "/api/pharmacy/proxy/";
  for (const [kind, key, body] of pharmacyItems) {
    await step(`pharmacy ${kind} ${key}`, async () => {
      const same = must(await maker.get(base + "config/" + kind), "list").filter(x => x.configKey === key);
      if (same.some(x => x.status === "ACTIVE")) return "already in force";
      let id = same.find(x => x.status === "PROPOSED")?.configId;
      if (!id) id = must(await maker.post(base + "config/" + kind, {key, body, sourceCitation: SOURCE}), "propose").configId;
      must(await checker.post(`${base}config/versions/${id}/review`, {approve: true, note: null}), "approve");
      return "approved";
    });
  }
  for (const p of products) {
    await step(`pharmacy stock ${p.code}`, async () => {
      const batchNo = "SYNTHETIC-" + p.code.slice(6, 10) + "-1";
      const rows = must(await maker.get(base + "stock"), "stock");
      let row = rows.find(x => x.productCode === p.code && x.batchNo === batchNo);
      if (row && Number(row.onHand) > 0) return "already in stock";
      const batchId = row?.batchId ?? must(await maker.post(base + "batches", {productCode: p.code, batchNo, expiryDate: "2028-12-31", unit: "UNIT"}), "batch").batchId;
      let movement = must(await maker.get(base + "movements"), "movements").find(x => x.batchId === batchId && x.status === "PROPOSED")?.movementId;
      movement ??= must(await maker.post(base + "movements", {movementType: "RECEIPT", batchId, locationCode: "SYNTHETIC_MAIN", quantity: "500", sourceRef: "SYNTHETIC opening stock", reasonCode: "SYNTHETIC_OPENING_STOCK"}), "movement").movementId;
      must(await checker.post(`${base}movements/${movement}/decision`, {approve: true, note: null}), "decision");
      return "received 500";
    });
  }
}

for (const [name, run] of [["laboratory", laboratory], ["imaging", imaging], ["formulary", formulary], ["pharmacy", pharmacy]]) {
  try { await run(); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}
console.log(failed ? `${failed} step(s) failed` : "demo configuration in force");
process.exitCode = failed ? 1 : 0;
