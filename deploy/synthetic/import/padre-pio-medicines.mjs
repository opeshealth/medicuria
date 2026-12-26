// Loads the St. Padre Pio Hospital pharmacy price list (padre-pio-medicines-2025-2026.json) through the app's own BFF routes:
// the product names as a hospital code system, one formulary entry per medicine (proposed, approved by a different person, activated),
// one pharmacy product control, and one charge code + price + dispense mapping per medicine. No database writes. No stock is received:
// the list has no quantities, so the pharmacy receives stock in the ordinary way.
// With --withdraw-others every other approved formulary entry (the demo medicines) is withdrawn and its pharmacy control and price mapping
// retired. Nothing is deleted: history stays readable.
// Re-runnable: what is already in force is skipped. Run: node deploy/synthetic/import/padre-pio-medicines.mjs [--withdraw-others | --withdraw-only] [--limit N]
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {signIn} from "../e2e/demo-session.mjs";
import {isControlledName} from "../../../apps/web/lib/pharmacy/controlled-names.mjs";

const list = JSON.parse(readFileSync(new URL("./padre-pio-medicines-2025-2026.json", import.meta.url), "utf8"));
const limitAt = process.argv.indexOf("--limit");
const items = limitAt > 0 ? list.items.slice(0, Number(process.argv[limitAt + 1])) : list.items;
const withdrawOnly = process.argv.includes("--withdraw-only");   // a long load can outlive its sign-in sessions: this runs the last part alone
const withdrawOthers = withdrawOnly || process.argv.includes("--withdraw-others");
const persona = (name, fallback) => process.env["PPH_" + name] || fallback;
const SOURCE = "St. Padre Pio Hospital pharmacy price list 2025-2026";
const SYSTEM_URI = "urn:medicuria:padre-pio:pharmacy-pricelist";
const VERSION_LABEL = "PPH-2025-2026-1";
const REVENUE = "PPH-REV-PHARMACY";

let failed = 0, done = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
async function step(name, fn, quiet = true) {
  try { const out = await fn(); done++; if (!quiet || !/^already/.test(out)) console.log(`${name}: ${out}`); }
  catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}
async function pages(session, path) {
  const rows = [];
  for (let page = 0; ; page++) {
    const d = must(await session.get(`${path}${path.includes("?") ? "&" : "?"}size=100&page=${page}`), "list " + path);
    rows.push(...d.items);
    if (!d.items.length || rows.length >= (d.total ?? 0)) return rows;
  }
}

const entryIds = new Map();   // code -> formulary entry id in upper case (the pharmacy and billing product code)
async function formulary() {
  const author = await signIn(persona("AUTHOR", "contentauthor")), clinical = await signIn(persona("REVIEWER", "contentclinicalreviewer")),
    policy = await signIn(persona("ACTIVATOR", "contentpolicyreviewer"));
  // The names go up in parts of 150: the content proxy refuses a request over 32 KB. Each part is its own small code system,
  // so every name stays in the one published version of its part.
  const versionOf = new Map();
  if (withdrawOnly) {
    const existing = new Map((await pages(author, "/api/content/proxy/formulary")).filter(x => x.status === "APPROVED").map(x => [x.entryKey, x]));
    for (const [key, e] of existing) if (key.startsWith("PPH-")) entryIds.set(key, e.id.toUpperCase());
    return {author, existing};
  }
  for (let part = 0; part * 150 < list.items.length; part++) {
    const slice = list.items.slice(part * 150, part * 150 + 150), uri = `${SYSTEM_URI}:part-${part + 1}`;
    await step(`hospital medicine names, part ${part + 1}`, async () => {
      let system = must(await author.get("/api/content/proxy/code-systems?size=100"), "list").items.find(x => x.systemUri === uri);
      system ??= must(await author.post("/api/content/proxy/code-systems", {systemUri: uri, name: `St. Padre Pio Hospital medicines, part ${part + 1}`, licensingClass: "INTERNAL"}), "create");
      const versions = must(await author.get(`/api/content/proxy/code-systems/${system.id}/versions`), "versions");
      let id = (versions.items ?? versions).find(x => x.status === "PUBLISHED" && x.versionLabel === VERSION_LABEL)?.id, out = "already published";
      if (!id) {
        const concepts = slice.map(d => ({code: d.code, status: "ACTIVE", displayEn: d.name, displayFr: d.name}));
        const canonical = [...concepts].sort((a, b) => a.code < b.code ? -1 : 1).map(c => `${c.code}|${c.status}|${c.displayEn}|${c.displayFr}|`).join("\n");
        id = must(await author.post(`/api/content/proxy/code-systems/${system.id}/imports`, {versionLabel: VERSION_LABEL,
          declaredChecksum: createHash("sha256").update(canonical, "utf8").digest("hex"), effectiveFrom: new Date(Date.now() - 60000).toISOString(), provenance: list.source, concepts}), "import").id;
        out = `published ${concepts.length} names`;
      }
      for (const d of slice) versionOf.set(d.code, id);
      return out;
    }, false);
  }
  const existing = new Map((await pages(author, "/api/content/proxy/formulary")).filter(x => ["DRAFT", "SUBMITTED", "APPROVED"].includes(x.status)).map(x => [x.entryKey, x]));
  const active = new Map((await pages(policy, "/api/content/proxy/activations?status=ACTIVE")).filter(x => x.status === "ACTIVE").map(x => [x.subjectKey, x]));
  for (const d of items) {
    const versionId = versionOf.get(d.code);
    if (!versionId) continue;
    await step(`formulary ${d.code} ${d.name}`, async () => {
      let entry = existing.get(d.code);
      entry ??= must(await author.post("/api/content/proxy/formulary", {entryKey: d.code, productVersionId: versionId, productCode: d.code,
        formulation: d.pack ? `pack ${d.pack}` : "pack not stated", route: d.route,
        permittedUse: `${SOURCE}, page ${d.sourcePage}. Category: ${d.category}. Selling price ${d.priceXaf} FCFA per ${d.pack || "unit sold"}.`,
        restrictions: [d.highAlert ? "HIGH_ALERT" : "NOT_HIGH_ALERT"]}), "create");
      entryIds.set(d.code, entry.id.toUpperCase());
      if (entry.status === "DRAFT") entry = must(await author.post(`/api/content/proxy/formulary/${entry.id}/submit`, {expectedVersion: entry.version}), "submit");
      if (entry.status === "SUBMITTED") entry = must(await clinical.post(`/api/content/proxy/formulary/${entry.id}/decision`, {expectedVersion: entry.version, approve: true, note: "On the official " + SOURCE}), "approve");
      const now = active.get(d.code);
      if (now?.subjectId === entry.id) return "already approved and active";
      must(await policy.post("/api/content/proxy/activations", {subjectType: "FORMULARY", subjectId: entry.id, expectedActiveId: now?.id ?? null}), "activate");
      return "approved and activated";
    });
  }
  return {author, existing};
}

async function pharmacy() {
  const maker = await signIn(persona("PHARMACY_MAKER", "pharmtech")), checker = await signIn(persona("PHARMACY_CHECKER", "pharmacychecker")), base = "/api/pharmacy/proxy/";
  const controls = must(await maker.get(base + "config/PRODUCT_CONTROL"), "controls");
  for (const d of withdrawOnly ? [] : items) {
    const code = entryIds.get(d.code);
    if (!code) continue;
    // A name on the fixed controlled list is never imported as "not controlled"; the service refuses it too. The others are classified by the hospital.
    const controlled = isControlledName(d.name);
    await step(`pharmacy control ${d.code}`, async () => {
      const same = controls.filter(x => x.configKey === code);
      if (same.some(x => x.status === "ACTIVE")) return "already in force";
      let id = same.find(x => x.status === "PROPOSED")?.configId;
      id ??= must(await maker.post(base + "config/PRODUCT_CONTROL", {key: code, body: {controlled, witnessRequired: controlled, maxDispenseQuantity: "500", unit: "UNIT"}, sourceCitation: SOURCE}), "propose").configId;
      must(await checker.post(`${base}config/versions/${id}/review`, {approve: true, note: null}), "approve");
      return "approved";
    });
  }
  return {maker, checker, controls};
}

const BILL = "/api/billing-and-cashier/proxy/config/";
async function billing() {
  const maker = await signIn(persona("BILLING_MAKER", "billingconfigmaker")), checker = await signIn(persona("BILLING_CHECKER", "billingconfigchecker"));
  const rows = {};
  for (const kind of ["ledger-accounts", "charge-codes", "tariff-prices", "service-tariffs"]) rows[kind] = must(await maker.get(BILL + kind), "list " + kind);
  async function ensure(kind, body, same, key) {
    const row = rows[kind].find(same);
    if (row?.status === "ACTIVE") return "already in force";
    const k = row ? key(row) : must(await maker.post(BILL + kind, body), "create").key;
    must(await checker.post(`${BILL}${kind}/${encodeURIComponent(k)}/approve`, {}), "approve");
    return "approved";
  }
  if (withdrawOnly) return {checker, rows};
  await step("ledger account " + REVENUE, () => ensure("ledger-accounts", {code: REVENUE, name: "Pharmacy sales", accountType: "REVENUE", normalSide: "CREDIT"}, r => r.code === REVENUE, r => r.code), false);
  const from = new Date(Date.now() - 3600_000).toISOString();
  for (const d of items) {
    const product = entryIds.get(d.code);
    if (!product) continue;
    const charge = "PPH-MED-" + d.code.slice(4);
    await step(`price ${d.code} = ${d.priceXaf} XAF`, async () => {
      const a = await ensure("charge-codes", {code: charge, description: `${d.name}${d.pack ? ", per " + d.pack : ""}`.slice(0, 240), currency: list.currency, revenueAccountCode: REVENUE}, r => r.code === charge, r => r.code);
      const b = await ensure("tariff-prices", {chargeCode: charge, currency: list.currency, unitPriceMinor: d.priceXaf, effectiveFrom: from, basisRef: `${SOURCE}, page ${d.sourcePage}`},
        r => r.charge_code === charge && ["ACTIVE", "DRAFT"].includes(r.status), r => r.price_id);
      const c = await ensure("service-tariffs", {sourceKind: "DISPENSE", sourceCode: product, chargeCode: charge},
        r => r.source_kind === "DISPENSE" && r.source_code === product && ["ACTIVE", "DRAFT"].includes(r.status), r => r.mapping_id);
      return [a, b, c].every(x => x === "already in force") ? "already in force" : "in force";
    });
  }
  return {checker, rows};
}

const content = await formulary().catch(e => { failed++; console.log("formulary: FAILED " + e.message); });
const pharm = await pharmacy().catch(e => { failed++; console.log("pharmacy: FAILED " + e.message); });
const bill = await billing().catch(e => { failed++; console.log("billing: FAILED " + e.message); });

if (withdrawOthers && content && pharm && bill && !failed) {
  const others = [...content.existing.values()].filter(x => x.status === "APPROVED" && !x.entryKey.startsWith("PPH-"));
  for (const e of others) {
    const code = e.id.toUpperCase();
    await step(`withdraw ${e.entryKey}`, async () => {
      must(await content.author.post(`/api/content/proxy/formulary/${e.id}/withdraw`, {expectedVersion: e.version}), "withdraw");
      for (const c of pharm.controls.filter(x => x.configKey === code && x.status === "ACTIVE")) must(await pharm.checker.post(`/api/pharmacy/proxy/config/versions/${c.configId}/retire`, {}), "retire control");
      for (const m of bill.rows["service-tariffs"].filter(x => x.source_kind === "DISPENSE" && x.source_code === code && x.status === "ACTIVE"))
        must(await bill.checker.post(`${BILL}service-tariffs/${encodeURIComponent(m.mapping_id)}/retire`, {}), "retire price mapping");
      return "withdrawn";
    }, false);
  }
  // Stock of anything that is no longer on the formulary is written off through an ordinary approved adjustment, so the pharmacy list shows only current medicines.
  if (limitAt < 0) {
    const current = new Set(entryIds.values()), base = "/api/pharmacy/proxy/";
    const reason = must(await pharm.maker.get(base + "config/MOVEMENT_REASONS"), "reasons").find(x => x.configKey === "ADJUST_OUT" && x.status === "ACTIVE")?.body?.codes?.[0];
    for (const row of must(await pharm.maker.get(base + "stock"), "stock").filter(x => !current.has(x.productCode) && Number(x.available) > 0)) {
      await step(`write off stock ${row.batchNo}`, async () => {
        if (!reason) throw new Error("no adjustment reason is configured");
        const id = must(await pharm.maker.post(base + "movements", {movementType: "ADJUST_OUT", batchId: row.batchId, locationCode: row.locationCode, quantity: String(Number(row.available)),
          sourceRef: "Medicine withdrawn from the formulary", reasonCode: reason}), "movement").movementId;
        must(await pharm.checker.post(`${base}movements/${id}/decision`, {approve: true, note: null}), "decision");
        return `written off ${Number(row.available)}`;
      }, false);
    }
  }
} else if (withdrawOthers) console.log("other medicines left as they are: the load above did not finish cleanly");

console.log(`${items.length} medicines, ${done} steps done, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
