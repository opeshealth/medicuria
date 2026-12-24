// SYNTHETIC DEMO ONLY. Gives the statistician's Reports page something to open: the analytics engineer proposes two report definitions, a different
// person (the analytics checker) approves them, and the report viewer runs each for this month to today. All through the app's own BFF routes.
// Needs computed values first (compute-demo-analytics.mjs). Re-runnable: an approved definition is reused; each run adds one new result.
// Run: node deploy/synthetic/e2e/seed-demo-reports.mjs
import {signIn} from "./demo-session.mjs";

const LABEL = "not approved for reporting";
const P = "/api/analytics/proxy/";
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
const maker = await signIn("analyticsengineer"), checker = await signIn("analyticschecker"), viewer = await signIn("analyticsviewer");

const reports = [
  {reportKey: "demo.activity.monthly", nameEn: `Monthly activity summary (${LABEL})`, nameFr: `Synthèse mensuelle d'activité (non approuvée pour les rapports)`,
    metricKeys: ["demo.ops.events.count", "demo.schedule.events.count", "demo.hr.events.count"], maxPeriodDays: 92, requiredPermission: "m28:read_operations"},
  {reportKey: "demo.billing.monthly", nameEn: `Monthly billing activity (${LABEL})`, nameFr: `Activité mensuelle de facturation (non approuvée pour les rapports)`,
    metricKeys: ["demo.billing.events.count"], maxPeriodDays: 92, requiredPermission: "m28:read_financial"},
];
const day = d => d.toISOString().slice(0, 10), now = new Date();
const period = {periodStart: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), periodEnd: day(now)};
let failed = 0;
for (const r of reports) {
  try {
    const rows = must(await maker.get(P + "reports?size=100"), "list").items.filter(x => x.reportKey === r.reportKey);
    let live = rows.find(x => x.status === "APPROVED");
    if (!live) {
      const draft = rows.find(x => x.status === "DRAFT") ?? must(await maker.post(P + "reports", r), "create");
      live = must(await checker.post(`${P}reports/${draft.id}/decision`, {expectedVersion: draft.version, approve: true, note: LABEL}), "approve");
    }
    const run = must(await viewer.post(`${P}reports/${live.id}/runs`, period), "run");
    console.log(`${r.reportKey}: run ${run.id ?? "?"} ${run.status ?? ""}`);
  } catch (e) { failed++; console.log(`${r.reportKey}: FAILED ${e.message}`); }
}
const done = await viewer.post(P + "runs/process?limit=10", {});
console.log(`process: HTTP ${done.status} ${JSON.stringify(done.data).slice(0, 200)}`);
const ok = must(await viewer.get(P + "runs?status=SUCCEEDED&size=5"), "runs");
console.log(`${ok.total ?? ok.items?.length} finished run(s)`);
process.exitCode = failed ? 1 : 0;
