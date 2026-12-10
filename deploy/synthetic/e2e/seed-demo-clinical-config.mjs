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
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
const imagingItems = [
  ["SCREENING_PROTOCOL", "screening-protocols", "DX", {title: "SYNTHETIC X-ray screening", source: SOURCE, questions: [{code: "PREGNANCY", en: "SYNTHETIC: Could the patient be pregnant?", fr: "SYNTHÉTIQUE : la patiente pourrait-elle être enceinte ?"}]}],
  ["SCREENING_PROTOCOL", "screening-protocols", "US", {title: "SYNTHETIC Ultrasound screening", source: SOURCE, questions: [{code: "PREPARATION", en: "SYNTHETIC: Preparation instructions followed?", fr: "SYNTHÉTIQUE : consignes de préparation suivies ?"}]}],
  ["REPORT_TEMPLATE", "report-templates", "DX", {title: "SYNTHETIC X-ray report", sections: "Findings, Impression, Comparison", source: SOURCE}],
  ["REPORT_TEMPLATE", "report-templates", "US", {title: "SYNTHETIC Ultrasound report", sections: "Findings, Impression, Comparison", source: SOURCE}],
  ["CRITICAL_FINDING_DEFINITION", "critical-finding-definitions", "SYNTHETIC-PNEUMOTHORAX", {title: "SYNTHETIC Pneumothorax", source: SOURCE}],
];
async function imaging() {
  const maker = await signIn("imagingconfigmaker"), checker = await signIn("imagingconfigchecker");
  for (const [kind, route, key, content] of imagingItems) {
    await step(`imaging ${kind} ${key}`, async () => {
      const same = must(await maker.get("/api/imaging/proxy/config/" + route), "list").items.filter(x => x.configKey === key);
      // A changed content is a new version (the questions of a screening protocol were once stored as loose keys, which made the title a question).
      if (same.some(x => x.status === "ACTIVE" && canon(x.content) === canon(content))) return "already in force";
      let id = same.find(x => x.status === "DRAFT")?.configId;
      if (!id) id = must(await maker.post("/api/imaging/proxy/config", {commandId: randomUUID(), kind, key, content}), "draft").configId;
      must(await checker.post(`/api/imaging/proxy/config/${id}/approve`, {}), "approve");
      return "approved";
    });
  }
  // The imaging room (an M02 resource of type IMAGING, created by seed-demo-staff-config.mjs) is approved for the demo procedures. M12 books an examination
  // only onto an approved resource; the key is the M02 resource id. SYNTHETIC: the hospital approves its own rooms and procedures.
  await step("imaging SCHEDULING_RESOURCE SYNTHETIC_IMAGING_ROOM", async () => {
    const tech = await signIn("imagingtech");
    const room = must(await tech.get("/api/scheduling/proxy/resources"), "resources").find(x => x.resource_type === "IMAGING" && x.status === "ACTIVE");
    if (!room) return "SKIPPED: no active IMAGING resource in scheduling yet (run seed-demo-staff-config.mjs first)";
    const same = must(await maker.get("/api/imaging/proxy/config/scheduling-resources"), "list").items.filter(x => x.configKey === room.id);
    if (same.some(x => x.status === "ACTIVE")) return "already in force";
    let id = same.find(x => x.status === "DRAFT")?.configId;
    if (!id) id = must(await maker.post("/api/imaging/proxy/config", {commandId: randomUUID(), kind: "SCHEDULING_RESOURCE", key: room.id,
      content: {DX: {LOCAL: ["SYN-CXR"]}, US: {LOCAL: ["SYN-US"]}}}), "draft").configId;
    must(await checker.post(`/api/imaging/proxy/config/${id}/approve`, {}), "approve");
    return "approved";
  });
}

// ---- M30 formulary (code system, one published version, entries approved and activated)
const SYSTEM_URI = "urn:medicuria:synthetic:products";
const products = [
  {code: "SYNTH_PARACETAMOL", en: "SYNTHETIC Paracetamol", fr: "SYNTHETIC Paracétamol", formulation: "SYNTHETIC 500 mg tablet"},
  {code: "SYNTH_AMOXICILLIN", en: "SYNTHETIC Amoxicillin", fr: "SYNTHETIC Amoxicilline", formulation: "SYNTHETIC 500 mg capsule"},
];
// M08 sends M13 the formulary entry id (upper case) as the product of every order, so stock and product controls are registered under that id.
const orderProductCode = new Map();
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
      orderProductCode.set(p.code, entry.id.toUpperCase());
      if (entry.status === "DRAFT") entry = must(await author.post(`/api/content/proxy/formulary/${entry.id}/submit`, {expectedVersion: entry.version}), "submit");
      if (entry.status === "SUBMITTED") entry = must(await clinical.post(`/api/content/proxy/formulary/${entry.id}/decision`, {expectedVersion: entry.version, approve: true, note: SOURCE}), "approve");
      const active = must(await policy.get("/api/content/proxy/activations?size=100&key=" + entryKey), "activations").items.find(x => x.subjectKey === entryKey && x.status === "ACTIVE");
      if (active?.subjectId === entry.id) return "already approved and active";
      must(await policy.post("/api/content/proxy/activations", {subjectType: "FORMULARY", subjectId: entry.id, expectedActiveId: active?.id ?? null}), "activate");
      return "approved and activated";
    });
  }
}

// ---- M08 medication reference: the terminology, the rule package and the two governed M08 settings that prescribing needs.
// SYNTHETIC placeholders only. The three code systems are the ones the demo's M09 dose policy already names (init/seed-dose-policy.sh). The one rule is an
// information note on high-alert medicines (severity INFO: it never blocks anything). A hospital replaces all of it with its own reviewed content.
const RULES_KEY = "SYNTHETIC-M08-RULES";
const referenceSystems = [
  {uri: "urn:synthetic-demo:units", name: "SYNTHETIC demo units", codes: [["MG", "SYNTHETIC milligram", "SYNTHETIC milligramme"], ["G", "SYNTHETIC gram", "SYNTHETIC gramme"], ["ML", "SYNTHETIC millilitre", "SYNTHETIC millilitre"], ["UNIT", "SYNTHETIC unit", "SYNTHETIC unité"], ["DAY", "SYNTHETIC day", "SYNTHETIC jour"], ["KG", "SYNTHETIC kilogram", "SYNTHETIC kilogramme"]]},
  {uri: "urn:synthetic-demo:routes", name: "SYNTHETIC demo routes", codes: [["ORAL", "SYNTHETIC oral", "SYNTHETIC orale"], ["IV", "SYNTHETIC intravenous", "SYNTHETIC intraveineuse"], ["IM", "SYNTHETIC intramuscular", "SYNTHETIC intramusculaire"]]},
  {uri: "urn:synthetic-demo:frequencies", name: "SYNTHETIC demo frequencies", codes: [["ONCE_DAILY", "SYNTHETIC once daily", "SYNTHETIC une fois par jour"], ["TWICE_DAILY", "SYNTHETIC twice daily", "SYNTHETIC deux fois par jour"], ["THREE_TIMES_DAILY", "SYNTHETIC three times daily", "SYNTHETIC trois fois par jour"], ["EVERY_8_HOURS", "SYNTHETIC every 8 hours", "SYNTHETIC toutes les 8 heures"]]},
];
async function medicationReference() {
  const author = await signIn("contentauthor"), clinical = await signIn("contentclinicalreviewer"), policy = await signIn("contentpolicyreviewer");
  for (const sys of referenceSystems) {
    await step(`medication terminology ${sys.uri}`, async () => {
      let system = must(await author.get("/api/content/proxy/code-systems?size=100"), "list").items.find(x => x.systemUri === sys.uri);
      system ??= must(await author.post("/api/content/proxy/code-systems", {systemUri: sys.uri, name: sys.name, licensingClass: "INTERNAL"}), "create");
      const versions = must(await author.get(`/api/content/proxy/code-systems/${system.id}/versions`), "versions");
      if ((versions.items ?? versions).some(x => x.status === "PUBLISHED")) return "already published";
      const concepts = sys.codes.map(([code, en, fr]) => ({code, status: "ACTIVE", displayEn: en, displayFr: fr}));
      const canonical = [...concepts].sort((a, b) => a.code < b.code ? -1 : 1).map(c => `${c.code}|${c.status}|${c.displayEn}|${c.displayFr}|`).join("\n");
      must(await author.post(`/api/content/proxy/code-systems/${system.id}/imports`, {versionLabel: "SYNTHETIC-1", declaredChecksum: createHash("sha256").update(canonical, "utf8").digest("hex"),
        effectiveFrom: new Date(Date.now() - 60000).toISOString(), provenance: SOURCE, concepts}), "import");
      return "published";
    });
  }
  const codeRefs = [];
  const add = (kind, system, ...codes) => { for (const code of codes) codeRefs.push({kind, system, code}); };
  const [units, routes, frequencies] = referenceSystems.map(x => x.uri);
  add("DOSE_UNIT", units, "MG", "G", "ML", "UNIT"); add("ROUTE", routes, "ORAL", "IV", "IM"); add("FREQUENCY", frequencies, "ONCE_DAILY", "TWICE_DAILY", "THREE_TIMES_DAILY", "EVERY_8_HOURS");
  add("DURATION_UNIT", units, "DAY"); add("DISPENSE_UNIT", units, "UNIT", "ML", "MG"); add("WEIGHT_UNIT", units, "KG");
  const definition = {schemaVersion: 1, codeRefs, rules: [{id: "SYNTH-HIGH-ALERT-NOTE", when: {all: [{field: "order.high_alert", op: "eq", value: true}]},
    advise: {code: "SYNTHETIC_HIGH_ALERT_NOTE", severity: "INFO", text: {en: "SYNTHETIC note: this is a high-alert medicine. Not clinically approved.", fr: "SYNTHETIC note : ce médicament est à haute surveillance. Non approuvé cliniquement."}}}]};
  const goldenCases = [
    {name: "high alert", facts: {order: {high_alert: true}}, expected: {FIRED: ["SYNTH-HIGH-ALERT-NOTE"], INDETERMINATE: []}},
    {name: "not high alert", facts: {order: {high_alert: false}}, expected: {FIRED: [], INDETERMINATE: []}},
  ];
  await step("medication rule package " + RULES_KEY, async () => {
    const list = must(await author.get("/api/content/proxy/packages?size=100&key=" + RULES_KEY), "packages").items.filter(x => x.packageKey === RULES_KEY);
    let pkg = list.find(x => x.status === "APPROVED") ?? list.find(x => ["DRAFT", "VALIDATED", "IN_REVIEW"].includes(x.status));
    pkg ??= must(await author.post("/api/content/proxy/packages", {packageKey: RULES_KEY, definition, sourceAttribution: SOURCE, dependsOn: referenceSystems.map(x => ({type: "CODE_SYSTEM", key: x.uri})),
      effectiveFrom: new Date(Date.now() - 60000).toISOString(), effectiveTo: null, goldenCases}), "create");
    if (pkg.status === "DRAFT") {
      pkg = must(await author.post(`/api/content/proxy/packages/${pkg.id}/validate`, {expectedVersion: pkg.version}), "validate");
      if (pkg.status !== "VALIDATED") throw new Error("validation failed: " + JSON.stringify(pkg.report).slice(0, 300));
    }
    if (pkg.status === "VALIDATED") pkg = must(await author.post(`/api/content/proxy/packages/${pkg.id}/submit`, {expectedVersion: pkg.version}), "submit");
    if (pkg.status === "IN_REVIEW") {
      for (const [who, role] of [[clinical, "CLINICAL"], [policy, "POLICY"]]) {
        pkg = must(await who.post(`/api/content/proxy/packages/${pkg.id}/review`, {expectedVersion: pkg.version, role, approve: true, reason: SOURCE, validForDays: 365}), "review " + role);
        if (pkg.status === "APPROVED") break;
      }
    }
    if (pkg.status !== "APPROVED") throw new Error("package is " + pkg.status);
    const active = must(await policy.get("/api/content/proxy/activations?size=100&key=" + RULES_KEY), "activations").items.find(x => x.subjectKey === RULES_KEY && x.status === "ACTIVE");
    if (active?.subjectId === pkg.id) return "already approved and active";
    must(await policy.post("/api/content/proxy/activations", {subjectType: "RULE_PACKAGE", subjectId: pkg.id, expectedActiveId: active?.id ?? null}), "activate");
    return "approved and activated";
  });
  // The two governed M08 settings: proposed by the configuration maker, approved by a different person. No database writes.
  const maker = await signIn("medconfigmaker"), checker = await signIn("medconfigchecker");
  const governed = [
    ["M08_RULE_PACKAGE", "rules", {requiredInputIds: ["m07.allergy_status"], rules: [{m30PackageKey: RULES_KEY}], overrideReasonCodes: ["SYNTHETIC_DEMO_OVERRIDE"]}, "SYNTHETIC-DEMO-NOT-A-CLINICAL-POLICY-0002"],
    ["M08_RELEASE_POLICY", "policy", {ticketTtlSeconds: 3600}, "SYNTHETIC-DEMO-NOT-A-CLINICAL-POLICY-0003"],
  ];
  for (const [kind, subject, payload, evidenceRef] of governed) {
    await step("M08 governed setting " + kind, async () => {
      const rows = must(await maker.get("/api/medication/proxy/configList"), "list").items.filter(x => x.kind === kind);
      if (rows.some(x => x.status === "ACTIVE")) return "already in force";
      let version = rows.find(x => x.status === "DRAFT")?.version;
      version ??= must(await maker.post("/api/medication/proxy/configPropose", {kind, payload, evidenceRef}), "propose").version;
      must(await checker.post(`/api/medication/proxy/configApprove/${subject}-${version}`, {}), "approve");
      return "approved";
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
];
const productControl = body => ({controlled: false, witnessRequired: false, maxDispenseQuantity: "100", unit: "UNIT", ...body});
async function pharmacy() {
  const maker = await signIn("pharmtech"), checker = await signIn("pharmacychecker"), base = "/api/pharmacy/proxy/";
  // A product with no formulary entry yet cannot be ordered, so it needs no stock; the step says so instead of registering a code no order carries.
  const stocked = products.filter(p => orderProductCode.has(p.code)).map(p => ({...p, code: orderProductCode.get(p.code), label: p.en}));
  const items = [...pharmacyItems, ...stocked.map(p => ["PRODUCT_CONTROL", p.code, productControl()])];
  for (const [kind, key, body] of items) {
    await step(`pharmacy ${kind} ${key}`, async () => {
      const same = must(await maker.get(base + "config/" + kind), "list").filter(x => x.configKey === key);
      if (same.some(x => x.status === "ACTIVE")) return "already in force";
      let id = same.find(x => x.status === "PROPOSED")?.configId;
      if (!id) id = must(await maker.post(base + "config/" + kind, {key, body, sourceCitation: SOURCE}), "propose").configId;
      must(await checker.post(`${base}config/versions/${id}/review`, {approve: true, note: null}), "approve");
      return "approved";
    });
  }
  for (const p of stocked) {
    await step(`pharmacy stock ${p.label}`, async () => {
      const batchNo = "SYNTHETIC-" + p.label.slice(10, 14).toUpperCase() + "-1";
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

for (const [name, run] of [["laboratory", laboratory], ["imaging", imaging], ["formulary", formulary], ["medication reference", medicationReference], ["pharmacy", pharmacy]]) {
  try { await run(); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}
console.log(failed ? `${failed} step(s) failed` : "demo configuration in force");
process.exitCode = failed ? 1 : 0;
