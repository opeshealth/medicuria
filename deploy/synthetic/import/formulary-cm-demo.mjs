// SYNTHETIC DEMO ONLY. Puts the 24 demo-dataset drugs, now named from the Cameroon 2026 reference list (DPML/LNME), on the demo formulary
// and in demo pharmacy stock, through the app's own BFF routes: proposed by a maker persona, approved by a different checker persona.
// Every approval note says "not clinically approved": the hospital's pharmacy and therapeutics committee must review its real formulary.
// No database writes. Re-runnable: what is already in force is skipped. Run: node deploy/synthetic/import/formulary-cm-demo.mjs
import {createHash} from "node:crypto";
import {signIn} from "../e2e/demo-session.mjs";
import {isControlledName} from "../../../apps/web/lib/pharmacy/controlled-names.mjs";

const SOURCE = "Standard default, to be confirmed by the hospital";
const SYSTEM_URI = "urn:medicuria:demo:cm-products";
// code | French name (Cameroon reference) | English | route | high alert | Cameroon reference record
const drugs = [
  ["CM_AMLODIPINE_5_TAB", "Amlodipine 5 mg comprimé", "Amlodipine 5 mg tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0294"],
  ["CM_AMOXICILLINE_500", "Amoxicilline 500 mg", "Amoxicillin 500 mg", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0102"],
  ["CM_HYPROMELLOSE_COLLYRE", "Hypromellose collyre (LUBRINEX)", "Hypromellose eye drops (LUBRINEX)", "OPHTHALMIC", false, "CM-DPML-ROW-acad55e9dc364ea9"],
  ["CM_CEFTRIAXONE_1G_INJ", "Ceftriaxone 1 g poudre injectable", "Ceftriaxone 1 g powder for injection", "INTRAVENOUS", false, "CM-LNME22-HG_HC_HREF_CHR-0535"],
  ["CM_CETIRIZINE_10_TAB", "Cétirizine 10 mg comprimé (ALLERCET)", "Cetirizine 10 mg tablet (ALLERCET)", "ORAL", false, "CM-DPML-ROW-ec9942af6a8dc86c"],
  ["CM_CLOTRIMAZOLE_1PC_CREME", "Clotrimazole 1 % crème (CANDID)", "Clotrimazole 1% cream (CANDID)", "TOPICAL", false, "CM-DPML-ROW-0be5bad6616c1bbd"],
  ["CM_GLUCOSE_5PC_INJ", "Glucose 5 % solution injectable", "Glucose 5% solution for injection", "INTRAVENOUS", false, "CM-LNME22-HG_HC_HREF_CHR-0506"],
  ["CM_SELS_FERREUX_100_TAB", "Sels ferreux 100 mg comprimé", "Ferrous salts 100 mg tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0266"],
  ["CM_ACIDE_FOLIQUE_5_TAB", "Acide folique 5 mg comprimé", "Folic acid 5 mg tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0263"],
  ["CM_HYDROCORTISONE_1PC_POM", "Hydrocortisone 1 % pommade", "Hydrocortisone 1% ointment", "TOPICAL", false, "CM-LNME22-HG_HC_HREF_CHR-0412"],
  ["CM_IBUPROFENE_400_TAB", "Ibuprofène 400 mg comprimé", "Ibuprofen 400 mg tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0037"],
  ["CM_INSULINE_RAPIDE_100UI", "Insuline humaine action rapide 100 UI/ml", "Human insulin, rapid-acting, 100 IU/ml", "SUBCUTANEOUS", true, "CM-LNME22-HG_HC_HREF_CHR-0402"],
  ["CM_METFORMINE_500_TAB", "Metformine 500 mg comprimé", "Metformin 500 mg tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0407"],
  ["CM_METRONIDAZOLE_500_TAB", "Métronidazole 500 mg comprimé", "Metronidazole 500 mg tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0092"],
  ["CM_MICONAZOLE_2PC_CREME", "Miconazole 2 % crème", "Miconazole 2% cream", "TOPICAL", false, "CM-LNME22-HG_HC_HREF_CHR-0165"],
  ["CM_OMEPRAZOLE_20_GEL", "Oméprazole 20 mg gélule", "Omeprazole 20 mg capsule", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0361"],
  ["CM_SRO_ZINC_SACHET", "SRO + Zinc, sachet", "ORS + zinc, sachet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0371"],
  ["CM_OXYTOCINE_10UI_INJ", "Oxytocine 10 UI/1 ml solution injectable", "Oxytocin 10 IU/1 ml injection", "INTRAMUSCULAR", true, "CM-LNME22-HG_HC_HREF_CHR-0464"],
  ["CM_PARACETAMOL_500_TAB", "Paracétamol 500 mg comprimé", "Paracetamol 500 mg tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0031"],
  ["CM_POVIDONE_IODEE_10PC", "Povidone iodée 10 % solution dermique (BETADINE)", "Povidone-iodine 10% skin solution (BETADINE)", "TOPICAL", false, "CM-DPML-ROW-d8a6b882d1f77a7a"],
  ["CM_SALBUTAMOL_100UG_AERO", "Salbutamol 100 µg aérosol", "Salbutamol 100 microgram inhaler", "INHALATION", false, "CM-LNME22-HG_HC_HREF_CHR-0501"],
  ["CM_NACL_09PC_PERF", "Chlorure de sodium 0,9 % perfusion", "Sodium chloride 0.9% infusion", "INTRAVENOUS", false, "CM-LNME22-HG_HC_HREF_CHR-0504"],
  ["CM_PANSEMENT_HYDROACTIF", "Pansement hydroactif (EPICITE HYDRO)", "Hydroactive dressing (EPICITE HYDRO)", "TOPICAL", false, "CM-DPML-ROW-412303bfc04e5d3d"],
  ["CM_SRO_ZINC_COMPRIME", "SRO + Zinc, comprimé", "ORS + zinc, tablet", "ORAL", false, "CM-LNME22-HG_HC_HREF_CHR-0371"],
].map(([code, fr, en, route, highAlert, ref]) => ({code, fr, en, route, highAlert, ref}));

let failed = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
async function step(name, fn) { try { console.log(`${name}: ${await fn()}`); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); } }

const entryIds = new Map();
async function formulary() {
  const author = await signIn("contentauthor"), clinical = await signIn("contentclinicalreviewer"), policy = await signIn("contentpolicyreviewer");
  let versionId;
  await step("Cameroon demo product list", async () => {
    let system = must(await author.get("/api/content/proxy/code-systems?size=100"), "list").items.find(x => x.systemUri === SYSTEM_URI);
    system ??= must(await author.post("/api/content/proxy/code-systems", {systemUri: SYSTEM_URI, name: "Cameroon 2026 reference - selection", licensingClass: "INTERNAL"}), "create");
    const versions = must(await author.get(`/api/content/proxy/code-systems/${system.id}/versions`), "versions");
    const published = (versions.items ?? versions).find(x => x.status === "PUBLISHED");
    if (published) { versionId = published.id; return "already published"; }
    const concepts = drugs.map(d => ({code: d.code, status: "ACTIVE", displayEn: d.en, displayFr: d.fr}));
    const canonical = [...concepts].sort((a, b) => a.code < b.code ? -1 : 1).map(c => `${c.code}|${c.status}|${c.displayEn}|${c.displayFr}|`).join("\n");
    versionId = must(await author.post(`/api/content/proxy/code-systems/${system.id}/imports`, {versionLabel: "CM-2026-DEMO-1", declaredChecksum: createHash("sha256").update(canonical, "utf8").digest("hex"),
      effectiveFrom: new Date(Date.now() - 60000).toISOString(), provenance: "Cameroon 2026 reference (DPML/LNME) - " + SOURCE, concepts}), "import").id;
    return "published";
  });
  if (!versionId) return;
  for (const d of drugs) {
    await step(`formulary ${d.code}`, async () => {
      const entryKey = d.code.replaceAll("_", "-");
      let entry = must(await author.get("/api/content/proxy/formulary?size=100&q=" + entryKey), "list").items.find(x => x.entryKey === entryKey && ["DRAFT", "SUBMITTED", "APPROVED"].includes(x.status));
      entry ??= must(await author.post("/api/content/proxy/formulary", {entryKey, productVersionId: versionId, productCode: d.code, formulation: d.fr.slice(0, 80), route: d.route,
        permittedUse: `${SOURCE}. Cameroon reference ${d.ref}`, restrictions: [d.highAlert ? "HIGH_ALERT" : "NOT_HIGH_ALERT"]}), "create");
      entryIds.set(d.code, entry.id.toUpperCase());
      if (entry.status === "DRAFT") entry = must(await author.post(`/api/content/proxy/formulary/${entry.id}/submit`, {expectedVersion: entry.version}), "submit");
      if (entry.status === "SUBMITTED") entry = must(await clinical.post(`/api/content/proxy/formulary/${entry.id}/decision`, {expectedVersion: entry.version, approve: true, note: SOURCE}), "approve");
      const active = must(await policy.get("/api/content/proxy/activations?size=100&key=" + entryKey), "activations").items.find(x => x.subjectKey === entryKey && x.status === "ACTIVE");
      if (active?.subjectId === entry.id) return "already approved and active";
      must(await policy.post("/api/content/proxy/activations", {subjectType: "FORMULARY", subjectId: entry.id, expectedActiveId: active?.id ?? null}), "activate");
      return "approved and activated";
    });
  }
}

async function pharmacy() {
  const maker = await signIn("pharmtech"), checker = await signIn("pharmacychecker"), base = "/api/pharmacy/proxy/";
  for (const d of drugs) {
    const code = entryIds.get(d.code);
    if (!code) continue;
    await step(`pharmacy control ${d.code}`, async () => {
      const same = must(await maker.get(base + "config/PRODUCT_CONTROL"), "list").filter(x => x.configKey === code);
      if (same.some(x => x.status === "ACTIVE")) return "already in force";
      let id = same.find(x => x.status === "PROPOSED")?.configId;
      id ??= must(await maker.post(base + "config/PRODUCT_CONTROL", {key: code, body: {controlled: isControlledName(d.en, d.fr), witnessRequired: d.highAlert || isControlledName(d.en, d.fr), maxDispenseQuantity: "100", unit: "UNIT"}, sourceCitation: SOURCE}), "propose").configId;
      must(await checker.post(`${base}config/versions/${id}/review`, {approve: true, note: null}), "approve");
      return "approved";
    });
    await step(`pharmacy stock ${d.code}`, async () => {
      const batchNo = "DEMO-" + d.code.slice(3, 15) + "-1";
      let row = must(await maker.get(base + "stock"), "stock").find(x => x.productCode === code && x.batchNo === batchNo);
      if (row && Number(row.onHand) > 0) return "already in stock";
      const batchId = row?.batchId ?? must(await maker.post(base + "batches", {productCode: code, batchNo, expiryDate: "2028-12-31", unit: "UNIT"}), "batch").batchId;
      let movement = must(await maker.get(base + "movements"), "movements").find(x => x.batchId === batchId && x.status === "PROPOSED")?.movementId;
      movement ??= must(await maker.post(base + "movements", {movementType: "RECEIPT", batchId, locationCode: "SYNTHETIC_MAIN", quantity: "500", sourceRef: "Opening stock - invented quantity, count before use", reasonCode: "OPENING_STOCK"}), "movement").movementId;
      must(await checker.post(`${base}movements/${movement}/decision`, {approve: true, note: null}), "decision");
      return "received 500";
    });
  }
}

for (const [name, run] of [["formulary", formulary], ["pharmacy", pharmacy]]) {
  try { await run(); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}
console.log(JSON.stringify(Object.fromEntries(entryIds)));
console.log(failed ? `${failed} step(s) failed` : "Cameroon demo formulary and stock in force");
process.exitCode = failed ? 1 : 0;
