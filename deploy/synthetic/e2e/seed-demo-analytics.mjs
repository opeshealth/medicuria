// SYNTHETIC DEMO ONLY. Prepares M28 analytics for the hospital director's home and the executive analytics pages (M28-S01..S05), through the app's own
// BFF routes: the analytics engineer registers the feed sources and proposes the metric definitions, and a different person, the analytics checker,
// verifies the sources and approves the definitions. The analytics-feed worker then sends the event counts by itself. No database writes.
// Re-runnable: a verified source or an approved definition is skipped, a pending one is decided, a suspended source is resubmitted first.
// Every name carries the label below: these definitions are invented for the demo, nobody with authority has agreed them.
// The last step, computing the values, needs m28:compute on POST metrics/{id}/values. While no seeded persona holds that permission and the BFF
// allow-list (apps/web/lib/analytics/proxy-policy.ts) refuses the route, the step is reported as BLOCKED and the script exits 2: nothing is bypassed.
// Run: node deploy/synthetic/e2e/seed-demo-analytics.mjs
import {signIn} from "./demo-session.mjs";

const LABEL = "SYNTHETIC demo value - not approved for reporting";
const P = "/api/analytics/proxy/";
let failed = 0, blocked = 0;
function must(r, what) {
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  return r.data;
}
async function step(name, fn) {
  try { console.log(`${name}: ${await fn()}`); }
  catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); }
}

const maker = await signIn("analyticsengineer"), checker = await signIn("analyticschecker"), director = await signIn("analyticsviewer");

// Feed sources: keys are those of services/analytics-feed/config/feed-sources.json. The worker sends only the event id, type and time.
// The demo data does not move every day, so staleness and lateness use the longest period the service accepts (30 days).
const sources = [
  {sourceKey: "ops.outbox", domain: "OPERATIONS", name: "Operations module events"},
  {sourceKey: "m02.schedule", domain: "OPERATIONS", name: "Scheduling events"},
  {sourceKey: "m24.hr", domain: "OPERATIONS", name: "HR and roster events"},
  {sourceKey: "m19.billing", domain: "FINANCIAL", name: "Billing events"},
];
for (const s of sources) {
  await step(`source ${s.sourceKey}`, async () => {
    const find = async () => must(await maker.get(P + "sources"), "list").find(x => x.sourceKey === s.sourceKey);
    let row = await find();
    if (row?.status === "VERIFIED") return "already verified";
    if (!row) row = must(await maker.post(P + "sources", {...s, name: `${s.name} (${LABEL})`, ownerRef: "SYNTHETIC-DEMO analytics engineer", contractVersion: 1,
      requiredFields: ["event_type"], maxLatenessMinutes: 43200, maxStalenessMinutes: 43200}), "register");
    else if (row.status === "SUSPENDED") row = must(await maker.post(`${P}sources/${row.id}/resubmission`, {expectedVersion: row.version, note: LABEL}), "resubmit");
    must(await checker.post(`${P}sources/${row.id}/verification`, {expectedVersion: row.version, approve: true, note: LABEL}), "verify");
    return "verified";
  });
}

// Metric definitions: plain event counts per source, also broken down by event type. minCell is the service's own floor for the domain (5, FINANCIAL 1).
const count = source => ({schemaVersion: 1, source, numerator: {agg: "COUNT"}, groupBy: "event_type", requireFields: ["event_type"]});
const metrics = [
  {metricKey: "demo.ops.events.count", domain: "OPERATIONS", minCell: 5, source: "ops.outbox", en: "Operations events recorded", fr: "Evenements des operations enregistres"},
  {metricKey: "demo.schedule.events.count", domain: "OPERATIONS", minCell: 5, source: "m02.schedule", en: "Scheduling events recorded", fr: "Evenements de planification enregistres"},
  {metricKey: "demo.hr.events.count", domain: "OPERATIONS", minCell: 5, source: "m24.hr", en: "HR and roster events recorded", fr: "Evenements RH et de planning enregistres"},
  {metricKey: "demo.billing.events.count", domain: "FINANCIAL", minCell: 1, source: "m19.billing", en: "Billing events recorded", fr: "Evenements de facturation enregistres"},
];
const approved = [];
for (const m of metrics) {
  await step(`metric ${m.metricKey}`, async () => {
    const rows = must(await maker.get(`${P}metrics?size=100`), "list").items.filter(x => x.metricKey === m.metricKey);
    const live = rows.find(x => x.status === "APPROVED");
    if (live) { approved.push(live); return "already approved"; }
    const draft = rows.find(x => x.status === "DRAFT") ?? must(await maker.post(P + "metrics", {metricKey: m.metricKey, nameEn: `${m.en} (${LABEL})`, nameFr: `${m.fr} (${LABEL})`,
      domain: m.domain, unit: "COUNT", definition: count(m.source), minCell: m.minCell, effectiveFrom: "2026-01-01"}), "create");
    approved.push(must(await checker.post(`${P}metrics/${draft.id}/decision`, {expectedVersion: draft.version, approve: true, note: LABEL}), "approve"));
    return "approved";
  });
}

// The feed worker reads the registry before each pass (every 30 seconds by default) and sends what the verified sources hold.
await step("feed ingestion", async () => {
  let fresh = [];
  for (let i = 0; i < 12; i++) {
    fresh = must(await maker.get(P + "freshness"), "freshness");
    if (fresh.length && fresh.every(f => Number(f.factCount) > 0)) break;
    await new Promise(r => setTimeout(r, 10000));
  }
  return fresh.map(f => `${f.sourceKey} ${f.factCount ?? "?"} events${f.stale ? " (stale)" : ""}${f.quarantined ? `, ${f.quarantined} set aside` : ""}`).join("; ") || "no source visible";
});

// Computation: this month to today. Refused today for every seeded persona; see the header.
const day = d => d.toISOString().slice(0, 10), now = new Date();
const period = {periodStart: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), periodEnd: day(now)};
for (const m of approved) {
  const r = await maker.post(`${P}metrics/${m.id}/values`, period);
  if (r.ok) console.log(`compute ${m.metricKey} ${period.periodStart}..${period.periodEnd}: ${r.data.rows} row(s)`);
  else { blocked++; console.log(`compute ${m.metricKey}: BLOCKED HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`); }
}

// What the director's home (dashboard) and the analytics pages (metric-values) receive.
await step("director: dashboard", async () => {
  const d = must(await director.get(P + "dashboard"), "dashboard");
  return `${d.tiles.length} tile(s)${d.tiles.map(t => ` | ${t.metricKey}=${t.value ?? t.numerator ?? t.state}`).join("")}; ${d.freshness.length} source(s) in the freshness table`;
});
for (const domain of ["OPERATIONS", "FINANCIAL"]) {
  await step(`director: ${domain} values`, async () => `${must(await director.get(`${P}metric-values?domain=${domain}`), "values").total} row(s)`);
}
console.log(failed ? `${failed} step(s) failed` : blocked ? `sources and definitions in force; ${blocked} computation(s) blocked` : "demo analytics computed");
process.exitCode = failed ? 1 : blocked ? 2 : 0;
