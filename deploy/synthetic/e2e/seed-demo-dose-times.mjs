// SYNTHETIC DEMO ONLY. Issues due times for the doses of authorized prescriptions, through the prescribing BFF route (M08 -> M09 hand-over), as the
// prescription authorizer (medauthorizer, who holds medication:dose:issue), so the nurses' "doses due" list has work. The service works out no schedule:
// the times below are invented demo times (one already past, so one dose shows as overdue), NOT a clinical schedule. No database writes.
// A refusal is printed with its code. Each run issues NEW dose times for the orders named in ORDERS.
// Run: ORDERS=<orderId>,<orderId> node deploy/synthetic/e2e/seed-demo-dose-times.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const who = await signIn("medauthorizer"), med = "/api/medication/proxy/";
const HOUR = 3600000, now = Date.now();
const at = h => new Date(Math.round((now + h * HOUR) / 60000) * 60000).toISOString().replace(".000Z", "Z");
let failed = 0, n = 0;
for (const order of (process.env.ORDERS || "").split(",").filter(Boolean)) {
  // every second order also gets one time already past
  const times = [...(n++ % 2 === 0 ? [at(-1)] : []), at(1), at(9), at(13), at(17), at(25)];
  const d = (await who.get(med + "detail/" + order)).data;
  const r = await who.post(med + "doses/" + order, {commandId: randomUUID(), ifVersion: d?.version, scheduledTimes: times});
  if (!r.ok) failed++;
  console.log(`order ${order}: ${r.ok ? `${times.length} dose times issued` : `REFUSED HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`}`);
}
console.log(failed ? `${failed} order(s) refused` : "dose times issued");
process.exit(failed ? 1 : 0);
