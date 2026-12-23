// SYNTHETIC DEMO ONLY. Loads an invented tariff and the service mappings that M19 automatic charge capture needs, through the app's own BFF routes:
// every entry is created by the billing configuration maker and approved by a different person, the billing configuration checker. No database writes.
// Re-runnable: what is already active is skipped, a draft is approved. The prices are invented demo values, labelled SYNTHETIC-DEMO: never a hospital tariff.
// Maps laboratory tests (every active test) and pharmacy products (every product with stock) to a charge. Registration, imaging, consultation and bed days
// stay unmapped on purpose: the hospital has not set a price for them, so capture lists them as unpriced with the reason instead of guessing.
// Run: node deploy/synthetic/e2e/seed-demo-charge-tariff.mjs
import {signIn} from "./demo-session.mjs";

const BASIS = "Invented price - not a hospital price";
const BASE = "/api/billing-and-cashier/proxy/config/";
let failed = 0;
function must(r, what) {
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  return r.data;
}
async function step(name, fn) {
  try { console.log(`${name}: ${await fn()}`); }
  catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}

const maker = await signIn("billingconfigmaker"), checker = await signIn("billingconfigchecker");

/** Creates the entry when no row matches, then has the other person approve it. `same` finds the existing row; `key` reads the key of a row. */
async function ensure(kind, body, same, key) {
  const rows = must(await maker.get(BASE + kind), "list");
  const row = rows.find(same);
  if (row?.status === "ACTIVE") return "already in force";
  const k = row ? key(row) : must(await maker.post(BASE + kind, body), "create").key;
  must(await checker.post(`${BASE}${kind}/${encodeURIComponent(k)}/approve`, {}), "approve");
  return "approved";
}
const byCode = code => r => r.code === code;
const code = r => r.code;

// Ledger and charge codes: the currency and the patient receivable already exist (the v4 billing import); a revenue account for services is new.
await step("ledger account SYN-REV-SERVICES", () => ensure("ledger-accounts",
  {code: "SYN-REV-SERVICES", name: "Service revenue", accountType: "REVENUE", normalSide: "CREDIT"}, byCode("SYN-REV-SERVICES"), code));

const charges = [
  {code: "SYN-DEMO-LAB-TEST", description: "Laboratory test", price: 1500},
  {code: "SYN-DEMO-IMAGING", description: "Imaging examination", price: 5000},
  {code: "SYN-DEMO-MEDICINE-UNIT", description: "Medicine, per unit dispensed", price: 50},
];
for (const c of charges) {
  await step(`charge code ${c.code}`, () => ensure("charge-codes",
    {code: c.code, description: c.description, currency: "XAF", revenueAccountCode: "SYN-REV-SERVICES"}, byCode(c.code), code));
  await step(`price ${c.code} = ${c.price} XAF`, () => ensure("tariff-prices",
    {chargeCode: c.code, currency: "XAF", unitPriceMinor: c.price, effectiveFrom: new Date(Date.now() - 3600_000).toISOString(), basisRef: BASIS},
    r => r.charge_code === c.code && ["ACTIVE", "DRAFT"].includes(r.status), r => r.price_id));
}

// Service mappings: source kind and source code as capture reads them (LAB_TEST: the test code; IMAGING: the procedure code; DISPENSE: the product code the pharmacy stocks).
const mappings = [];
await step("laboratory tests to map", async () => {
  const lab = await signIn("labconfigmaker");
  const tests = must(await lab.get("/api/lab/proxy/config/TEST"), "tests").versions.filter(x => x.status === "ACTIVE").map(x => x.testCode);
  for (const t of new Set(tests)) mappings.push({sourceKind: "LAB_TEST", sourceCode: t, chargeCode: "SYN-DEMO-LAB-TEST"});
  return `${new Set(tests).size} active`;
});
await step("pharmacy products to map", async () => {
  const pharm = await signIn("pharmtech");
  const products = must(await pharm.get("/api/pharmacy/proxy/stock"), "stock").map(x => x.productCode);
  for (const p of new Set(products)) mappings.push({sourceKind: "DISPENSE", sourceCode: p, chargeCode: "SYN-DEMO-MEDICINE-UNIT"});
  return `${new Set(products).size} stocked`;
});
// The two examinations of the demo set-up (seed-demo-clinical-config.mjs): without a price a scan answers "No price yet".
for (const x of ["SYN-CXR", "SYN-US"]) mappings.push({sourceKind: "IMAGING", sourceCode: x, chargeCode: "SYN-DEMO-IMAGING"});
for (const m of mappings) {
  await step(`service ${m.sourceKind} ${m.sourceCode} -> ${m.chargeCode}`, () => ensure("service-tariffs", m,
    r => r.source_kind === m.sourceKind && r.source_code === m.sourceCode && ["ACTIVE", "DRAFT"].includes(r.status), r => r.mapping_id));
}
console.log(failed ? `${failed} step(s) failed` : "demo charge tariff in force");
process.exitCode = failed ? 1 : 0;
