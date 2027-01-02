// SYNTHETIC DEMO ONLY. Loads the small governed configuration the daily staff workflows need, through the app's own BFF routes, each item proposed
// by a maker persona and approved by a different checker persona: M07 allergy terminology bindings, M10 nursing task policies, and the M02 facility
// time zone, one clinic resource and bookable appointment slots (published by the scheduler). No database writes (read-only SELECT only, to know what is in force).
// None is clinically approved, and the source of each says so in plain words: the hospital's own clinical owners must replace them. Re-runnable.
// Run: node deploy/synthetic/e2e/seed-demo-staff-config.mjs [allergy] [nursing] [scheduling] [printing] [triage]   (no name = all of them)
// A stack without the failover set has one database container: name it in MEDICURIA_SYNTHETIC_PG_CONTAINER (medicuria-synthetic-postgres-1).
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const SOURCE = "Standard default, to be confirmed by the hospital";
let failed = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
async function step(name, fn) { try { console.log(`${name}: ${await fn()}`); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); } }
const PG = process.env.MEDICURIA_SYNTHETIC_PG_CONTAINER || "medicuria-synthetic-pg-b-1";
const sql = (db, q) => execFileSync("docker", ["exec", "-u", "postgres", PG, "psql", "-h", "/var/run/postgresql", "-d", db, "-At", "-c", q],
  {encoding: "utf8", env: {...process.env, MSYS_NO_PATHCONV: "1"}}).trim();

// ---- M07 governed safety configuration (maker medconfigmaker, a different checker medconfigchecker): allergy terminology bindings, and the registry of
// the safety inputs the services themselves write (without it no allergy, medication order or dose can be recorded: the write is refused as unconfigured).
// The registry only lists inputs that exist in the code; it carries no clinical threshold and no freshness limit (those stay with the clinical owners).
const governed = [
  ["M07 allergy terminology bindings", "M07_TERMINOLOGY_BINDINGS", "SYNTHETIC-DEMO-ALLERGY-TERMS",
    {substanceSystems: ["urn:medicuria:synthetic:allergy-substances", "urn:medicuria:synthetic:products"], manifestationSystems: ["urn:medicuria:synthetic:allergy-reactions", "urn:medicuria:allergy-reactions"], allowUncodedSubstance: true}],
  ["Safety input registry", "SAFETY_INPUT_REGISTRY", "SYNTHETIC-DEMO-SAFETY-INPUTS", {inputs: [
    {inputId: "m07.allergy_status", sourceModule: "M07", sourceField: "allergy_list.state", affectsDecisions: ["prescribing_check", "dose_administration_check"], freshnessRuleRef: null, asyncAllowed: false},
    {inputId: "medication.active_orders", sourceModule: "M08", sourceField: "medication_order.status", affectsDecisions: ["prescribing_check", "dose_administration_check"], freshnessRuleRef: null, asyncAllowed: false},
    {inputId: "medication.reconciled_history", sourceModule: "M08", sourceField: "medication_reconciliation.status", affectsDecisions: ["prescribing_check"], freshnessRuleRef: null, asyncAllowed: false},
    {inputId: "m09.dose_event", sourceModule: "M09", sourceField: "medication_dose.outcome", affectsDecisions: ["dose_administration_check"], freshnessRuleRef: null, asyncAllowed: false}]}],
];
async function allergy() {
  for (const [name, kind, evidenceRef, payload] of governed) {
    await step(name, async () => {
      if (sql("clinical_synthetic_test", `SELECT count(*) FROM safety_governed_config WHERE config_kind='${kind}' AND status='ACTIVE'`) !== "0") return "already in force";
      const maker = await signIn("medconfigmaker"), checker = await signIn("medconfigchecker");
      let version = Number(sql("clinical_synthetic_test", `SELECT coalesce(max(config_version),0) FROM safety_governed_config WHERE config_kind='${kind}' AND status='DRAFT'`));
      if (!version) version = must(await maker.post("/api/allergies/config/" + kind, {commandId: randomUUID(), evidenceRef, payload}), "propose").version;
      must(await checker.post(`/api/allergies/config/${kind}/${version}/approve`, {commandId: randomUUID()}), "approve");
      return `version ${version} approved`;
    });
  }
}

// ---- M10 nursing task policies (maker nurseplanner, a different checker nursechecker)
const CATEGORY_SYSTEM = "urn:medicuria:nursing-task-category";
const nursingPolicies = [
  {categoryCode: "OBSERVATION_ROUND", graceSeconds: 1800, critical: false, requiresVerification: false},
  {categoryCode: "MEDICATION_SUPPORT", graceSeconds: 900, critical: true, escalateAfterSeconds: 1800, requiresVerification: true},
  {categoryCode: "WOUND_CARE", graceSeconds: 3600, critical: false, requiresVerification: false},
  {categoryCode: "MOBILISATION", graceSeconds: 3600, critical: false, requiresVerification: false},
  {categoryCode: "HYGIENE_AND_COMFORT", graceSeconds: 7200, critical: false, requiresVerification: false},
];
async function nursing() {
  const maker = await signIn("nurseplanner"), checker = await signIn("nursechecker");
  for (const p of nursingPolicies) {
    await step(`M10 nursing policy ${p.categoryCode}`, async () => {
      const list = must(await maker.get("/api/nursing/proxy/policies"), "list").policies;
      const same = list.filter(x => x.categorySystem === CATEGORY_SYSTEM && x.categoryCode === p.categoryCode);
      if (same.some(x => x.status === "ACTIVE")) return "already in force";
      let id = same.find(x => x.status === "PROPOSED")?.policyId;
      if (!id) id = must(await maker.post("/api/nursing/proxy/policies", {commandId: randomUUID(), categorySystem: CATEGORY_SYSTEM, sourceRef: SOURCE, ...p}), "propose").policyId;
      must(await checker.post(`/api/nursing/proxy/policies/${id}/review`, {decision: "ACTIVATE"}), "activate");
      return "activated";
    });
  }
}

// ---- M02 scheduling: facility zone, one clinic resource, weekly slots on working days (scheduler publishes; roster is not required for a clinic room)
async function scheduling() {
  const s = await signIn("scheduler"), base = "/api/scheduling/proxy/";
  await step("M02 facility time zone", async () => {
    const f = must(await s.get(base + "facility/settings"), "read");
    if (f.configured) return `already ${f.timeZone}`;
    must(await s.post(base + "facility/settings", {timeZone: "Africa/Douala"}), "set");
    return "set to Africa/Douala (the hospital confirms its own zone)";
  });
  const day = d => d.toISOString().slice(0, 10);
  const from = new Date(Date.now() + 86400000), until = new Date(Date.now() + 28 * 86400000);
  // One bookable resource per kind the demo workflows need: the clinic room and the imaging room (M12 booking links an IMAGING appointment).
  for (const [label, code, type, starts, nameEn, nameFr] of [
    ["clinic", "SYNTHETIC_GENERAL_CLINIC", "CLINIC", ["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00", "15:30"], "General clinic", "Consultation générale"],
    ["imaging", "SYNTHETIC_IMAGING_ROOM", "IMAGING", ["08:00", "09:00", "10:00", "11:00", "14:00", "15:00"], "Imaging room", "Salle d’imagerie"],
  ]) {
    let resource;
    await step(`M02 ${label} resource`, async () => {
      const list = must(await s.get(base + "resources"), "list");
      resource = list.find(x => x.resource_code === code);
      if (resource) return "already present";
      const made = must(await s.post(base + "resources", {resourceCode: code, resourceType: type, rosterRequired: false, nameEn, nameFr}), "create");
      resource = {id: made.id}; return "created";
    });
    if (!resource) continue;
    await step(`M02 ${label} appointment slots`, async () => {
      let created = 0, skipped = 0;
      for (const start of starts) {
        const r = must(await s.post(base + "recurrence-rules", {resourceId: resource.id, localStart: start, durationMinutes: 30, daysOfWeek: [1, 2, 3, 4, 5, 6],
          validFrom: day(from), validUntil: day(until)}), "recurrence " + start);
        created += Number(r.slotsCreated ?? 0); skipped += Number(r.slotsSkipped ?? 0);
      }
      return `published (${created} new, ${skipped} skipped or already present)`;
    });
  }
}

// ---- M19 receipt and invoice print templates (maker cashier holds m19:config, a different checker billingapprover holds m19:config_approve)
const printTemplates = [["P11", "en", "Payment receipt"], ["P11", "fr", "Reçu de paiement"], ["P10", "en", "Hospital invoice"], ["P10", "fr", "Facture hospitalière"],
  ["DOC-M19-03", "en", "Cashier shift reconciliation"], ["DOC-M19-03", "fr", "Rapprochement de caisse"], ["DOC-M19-06", "en", "Refund and credit note"], ["DOC-M19-06", "fr", "Remboursement et avoir"],
  ["DOC-M19-09", "en", "Daily cashier report"], ["DOC-M19-09", "fr", "Rapport quotidien de caisse"]];
async function printing() {
  const maker = await signIn("cashier"), checker = await signIn("billingapprover"), base = "/api/billing-and-cashier/proxy/print/templates";
  for (const [docCode, locale] of printTemplates) {
    await step(`M19 print template ${docCode} ${locale}`, async () => {
      const list = must(await maker.get(base), "list");
      const same = list.filter(x => (x.docCode ?? x.doc_code) === docCode && x.locale === locale);
      const active = same.find(x => x.status === "ACTIVE"), old = x => /SYNTHETIC|DEMO/.test([x.issuerName, x.footerText, x.legalNoticeText].join(" "));
      if (active && !old(active)) return "already in force";
      const draft = same.find(x => x.status === "DRAFT" && !old(x));
      let id = draft?.templateId ?? draft?.template_id;
      id ??= must(await maker.post(base, {docCode, locale, issuerName: "Padre Pio Hospital", issuerTaxId: null, issuerAddress: null, seriesLabel: null,
        footerText: null, legalNoticeText: locale === "fr" ? "Document non fiscal" : "Not a fiscal document"}), "create").templateId;
      // The words of an approved template never change, so one with the old marker is retired and the new one approved by the other person. Papers already issued keep theirs.
      if (active) must(await maker.post(`${base}/${active.templateId ?? active.template_id}/retire`, {}), "retire the old wording");
      must(await checker.post(`${base}/${id}/approve`, {}), "approve");
      return "approved";
    });
  }
  // Every other money paper (cash pay-out slip, deposit receipt, price list and the rest): the same two presses a hospital makes in Billing setup.
  await step("M19 print templates of the other papers", async () => {
    const made = must(await maker.post(`${base}/prepare`, {}), "prepare").prepared;
    const list = must(await checker.get(base), "list"), inForce = new Set(list.filter(x => x.status === "ACTIVE").map(x => `${x.docCode} ${x.locale}`)), newest = new Map();
    for (const x of list) if (x.status === "DRAFT" && !x.proposedByMe && !inForce.has(`${x.docCode} ${x.locale}`) && !newest.has(`${x.docCode} ${x.locale}`)) newest.set(`${x.docCode} ${x.locale}`, x.templateId);
    if (!newest.size) return "already in force";
    return `${made} prepared, ${must(await checker.post(`${base}/approve`, {templateIds: [...newest.values()]}), "approve").approved} approved`;
  });
}

// ---- M03 triage acuity policy (maker medconfigmaker holds triage:policy_propose, a different checker medconfigchecker holds triage:policy_review).
// Standard labels: they stand in until the hospital's clinical owners approve their own. Rank 1 is the most urgent (it bypasses the payment wait).
const acuityLabels = [
  ["P1", 1, "Immediate", "Immédiat"], ["P2", 2, "Urgent", "Urgent"],
  ["P3", 3, "Standard", "Standard"], ["P4", 4, "Non-urgent", "Non urgent"],
].map(([code, rank, labelEn, labelFr]) => ({code, rank, labelEn, labelFr}));
async function triage() {
  await step("M03 triage acuity policy", async () => {
    const maker = await signIn("medconfigmaker"), checker = await signIn("medconfigchecker"), route = "/api/clinical/triage/acuity-policy";
    const now = await maker.get(route);
    if (now.status === 404) return "SKIPPED: the acuity policy route or the maker's triage:policy_propose grant is not deployed yet (rebuild web, regenerate pilot roles)";
    if (!now.ok) throw new Error(`read: HTTP ${now.status}`);
    const oldWords = v => (v?.labels ?? []).some(l => /SYNTHETIC/.test(`${l.labelEn} ${l.labelFr}`)); // a version with the old marker is replaced by a new one
    if (now.data.active && !now.data.active.standard && !oldWords(now.data.active)) return `already in force (version ${now.data.active.version})`;
    const proposed = (now.data.versions ?? []).find(v => v.status === "PROPOSED" && !oldWords(v))?.policyId
      ?? must(await maker.post(route, {commandId: randomUUID(), sourceRef: SOURCE, labels: acuityLabels}), "propose").policyId;
    must(await checker.post(`${route}/${proposed}/activate`, {note: SOURCE}), "activate");
    return "activated (4 labels)";
  });
}

const parts = [["allergy", allergy], ["nursing", nursing], ["scheduling", scheduling], ["printing", printing], ["triage", triage]], only = process.argv.slice(2);
const unknown = only.filter(x => !parts.some(([name]) => name === x));
if (unknown.length) { console.log(`unknown part: ${unknown.join(", ")}; known: ${parts.map(([name]) => name).join(", ")}`); process.exit(1); }
for (const [name, run] of only.length ? parts.filter(([name]) => only.includes(name)) : parts) {
  try { await run(); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}
console.log(failed ? `${failed} step(s) failed` : "staff configuration in force");
process.exitCode = failed ? 1 : 0;
