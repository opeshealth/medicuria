// SYNTHETIC DEMO ONLY. Shows what automatic charge capture produced, as the accountant sees it (the same BFF routes the Billing screens call).
// Run after enable-charge-capture.sh and seed-demo-charge-tariff.mjs: node deploy/synthetic/e2e/verify-charge-capture.mjs
import {signIn} from "./demo-session.mjs";
const acct = await signIn("billing");
async function show(title, path) {
  const r = await acct.get("/api/billing-and-cashier/proxy" + path);
  const rows = Array.isArray(r.data) ? r.data : (r.data?.items ?? r.data?.rows ?? r.data);
  console.log(`${title}: HTTP ${r.status}`, JSON.stringify(rows).slice(0, 900));
}
await show("uninvoiced (priced, waiting for an invoice)", "/worklists/uninvoiced?limit=20");
await show("unpriced (captured, no price or mapping yet - the reason is listed)", "/worklists/unpriced?limit=20");
