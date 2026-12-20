// SYNTHETIC DEMO ONLY. Gives M19 billing the small base configuration a registration payment needs and pays the registration of the triage visits named
// in VISITS in cash, through the app's own BFF routes (/api/billing-and-cashier/proxy), as the real roles: the billing configuration maker creates each entry and a different
// person, the billing configuration checker, approves it; the cashier opens a cash shift, opens the account, adds and posts the charge, the billing officer drafts
// the invoice, the cashier issues it and takes the payment. Triage then clears the routine call on its own read of M19. No database writes. Re-runnable: active entries are kept and
// every payment step carries a key derived from the visit, so a rerun replays.
// The registration price (500 XAF) is the demo dataset's invented value, labelled SYNTHETIC-DEMO: never a hospital tariff.
// Run: VISITS=<patientId>:<triageCaseId>,... node deploy/synthetic/e2e/seed-demo-registration-payments.mjs
import {createHash} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const CUR = "XAF", REG_CODE = "SYN-DEMO-REGISTRATION", REG_PRICE = 500, BASE = "/api/billing-and-cashier/proxy/";
const key = (...p) => { const h = createHash("sha256").update(p.join("|")).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
let failed = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
async function step(name, fn) { try { console.log(`${name}: ${await fn()}`); return true; } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); return false; } }
const maker = await signIn("billingconfigmaker"), checker = await signIn("billingconfigchecker"), cashier = await signIn("cashier"), billing = await signIn("billing");

const config = [
  ["currencies", {code: CUR, minorDigits: 0}, CUR],
  ["ledger-accounts", {code: "SYN-AR-PATIENT", name: "SYNTHETIC-DEMO patient receivable", accountType: "ASSET", normalSide: "DEBIT"}, "SYN-AR-PATIENT"],
  ["ledger-accounts", {code: "SYN-REV-REG", name: "SYNTHETIC-DEMO registration revenue", accountType: "REVENUE", normalSide: "CREDIT"}, "SYN-REV-REG"],
  ["ledger-accounts", {code: "SYN-CASH", name: "SYNTHETIC-DEMO cash drawer", accountType: "ASSET", normalSide: "DEBIT"}, "SYN-CASH"],
  ["system-accounts", {role: "PATIENT_RECEIVABLE", accountCode: "SYN-AR-PATIENT"}, "PATIENT_RECEIVABLE"],
  ["charge-codes", {code: REG_CODE, description: "Registration (SYNTHETIC-DEMO tariff)", currency: CUR, revenueAccountCode: "SYN-REV-REG"}, REG_CODE],
  ["tariff-prices", {chargeCode: REG_CODE, currency: CUR, unitPriceMinor: REG_PRICE, effectiveFrom: new Date(Date.now() - 3600_000).toISOString(), basisRef: "SYNTHETIC-DEMO invented tariff - not a hospital price"}, null],
  ["tender-types", {code: "CASH", kind: "CASH", requiresGateway: false, ledgerAccountCode: "SYN-CASH"}, "CASH"],
  ["ledger-accounts", {code: "SYN-MOMO", name: "SYNTHETIC-DEMO mobile money clearing", accountType: "ASSET", normalSide: "DEBIT"}, "SYN-MOMO"],
  ["tender-types", {code: "MOBILE_MONEY", kind: "MOBILE_MONEY", requiresGateway: false, ledgerAccountCode: "SYN-MOMO"}, "MOBILE_MONEY"],
  // The consultation fee before triage (V486): every arrival is a TRIAGE_ARRIVAL/ARRIVAL service, priced only through this mapping. Without it the
  // fee is NOT_CONFIGURED and triage answers consultation_fee_not_configured instead of holding the unpaid patient (payment_not_cleared).
  ["service-tariffs", {sourceKind: "TRIAGE_ARRIVAL", sourceCode: "ARRIVAL", chargeCode: REG_CODE}, "TRIAGE_ARRIVAL"],
];
for (const [kind, body, natural] of config) {
  await step(`config ${kind} ${natural ?? body.chargeCode}`, async () => {
    const rows = must(await maker.get(BASE + "config/" + kind), "list");
    const same = (Array.isArray(rows) ? rows : []).find(r => natural ? Object.values(r).includes(natural) : (r.charge_code ?? r.chargeCode) === body.chargeCode && ["ACTIVE", "DRAFT"].includes(String(r.status)));
    if (same && String(same.status) === "ACTIVE") return "already active";
    const k = same ? (same.key ?? same.code ?? same.role ?? same.price_id ?? same.priceId ?? same.mapping_id) : must(await maker.post(BASE + "config/" + kind, body), "create").key;
    must(await checker.post(`${BASE}config/${kind}/${encodeURIComponent(k)}/approve`, {}), "approve");
    return "approved";
  });
}
await step("cashier cash shift", async () => {
  const open = must(await cashier.get(BASE + "shifts?status=OPEN"), "shifts");
  if (Array.isArray(open) && open.length) return "already open";
  must(await cashier.post(BASE + "shifts", {currency: CUR, openingFloatMinor: 0}), "open shift");
  return "opened";
});

for (const pair of (process.env.VISITS || "").split(",").filter(Boolean)) {
  const [patientRef, visitRef] = pair.split(":");
  await step(`registration payment for visit ${visitRef}`, async () => {
    const post = (name, path, body) => cashier.post(BASE + path, body, {"idempotency-key": key(name, visitRef)}).then(r => must(r, name));
    const account = await post("account", "accounts", {patientRef, visitRef, currency: CUR});
    const charge = await post("charge", "charges", {accountId: account.accountId, chargeCode: REG_CODE, quantity: 1, sourceKind: "SYNTHETIC_DEMO", sourceRef: visitRef});
    await post("post", `charges/${charge.chargeId}/post`, {});
    // The invoice is drafted by the billing officer and issued by the cashier: the service refuses an issue by the person who drafted it.
    let drafted = await billing.post(BASE + `accounts/${account.accountId}/invoices`, {}, {"idempotency-key": key("invoice-billing", visitRef)}), issuer = cashier;
    if (!drafted.ok) { drafted = await cashier.post(BASE + `accounts/${account.accountId}/invoices`, {}, {"idempotency-key": key("invoice", visitRef)}); issuer = billing; }
    const invoice = must(drafted, "invoice");
    must(await issuer.post(BASE + `invoices/${invoice.invoiceId}/issue`, {}, {"idempotency-key": key("issue-" + issuer.persona, visitRef)}), "issue as " + issuer.persona);
    await post("payment", "payments", {invoiceId: invoice.invoiceId, tenderCode: "CASH", amountMinor: invoice.totalMinor, receivedMinor: invoice.totalMinor, businessKey: "SYN-DEMO-" + visitRef});
    return `paid ${invoice.totalMinor} ${CUR} in cash, invoice ${invoice.invoiceId}`;
  });
}
console.log(failed ? `${failed} step(s) failed` : "registration payments in place");
process.exit(failed ? 1 : 0);
