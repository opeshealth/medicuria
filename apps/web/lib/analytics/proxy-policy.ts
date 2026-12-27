// Allow-list for the M28 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
// Ingestion, source credentials, rebuild, quarantine and metric computation are service-to-service concerns and are NOT reachable from a browser.
// Source registration, approval, pause and the worker settings are forwarded like the definitions below.
// Definition authoring and approval are forwarded; the service enforces m28 permissions and that a different person approves.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 "facility-settings", "facility-settings/counting", "facility-settings/history",
 "freshness", "metrics", "metric-values", "dashboard", "cell-aggregates", "reports", "runs", `runs/${uuid}`, "schedules", "exports", "suppression-policies", "sources", "feed-settings",
 "programme-indicators",
 // Hospital statistician: report types, statutory reports, the reporting calendar, hand-entered figures and correction requests.
 "stat-report-types", "stat-reports", `stat-reports/${uuid}`, "stat-calendar", "stat-manual-entries", "stat-corrections",
 // Official report forms (one version, or the one in force for a period), a report's rows in pages, its DHIS2 data value set and its transmissions.
 "stat-templates", `stat-templates/${uuid}`, "stat-templates/active", `stat-reports/${uuid}/(?:content|dhis2|transmissions)`
].map(re);
const POST_ROUTES = [
 "facility-settings/[a-z][a-z0-9_]{2,59}(?:/decision)?",
 `reports/${uuid}/runs`, `runs/${uuid}/exports`, `exports/${uuid}/decision`, `exports/${uuid}/download`, "runs/process", "suppression-policies", `suppression-policies/${uuid}/decision`,
 "metrics", `metrics/${uuid}/decision`, "reports", `reports/${uuid}/decision`, `reports/${uuid}/schedule`,
 "sources", `sources/${uuid}/verification`, `sources/${uuid}/suspension`, `sources/${uuid}/resubmission`, "feed-settings",
 // Programme indicator values of the programme pages; the service requires m28:compute and the domain read, and reads only ACTIVE definitions.
 `programme-indicators/${uuid}/values`,
 // A sheet printed or saved straight from a screen is recorded first; the service checks the read permission and stores fixed words and a row count.
 "outputs",
 // Hospital statistician report workflow; the service enforces the permissions and that a different person approves.
 "stat-reports", `stat-reports/${uuid}/(?:content|ready|decision|submission|acknowledgement|revision)`,
 "stat-manual-entries", `stat-manual-entries/${uuid}/review`, "stat-corrections", `stat-corrections/${uuid}/resolution`,
 // A new version of an official form and its activation (m28:stat_template_manage); the DHIS2 file taken to upload and what DHIS2 answered (m28:stat_submit).
 "stat-templates", `stat-templates/${uuid}/activation`, `stat-reports/${uuid}/transmission`, `stat-reports/${uuid}/transmission/${uuid}/outcome`,
 // Drawing 18: stop or start a report schedule (m28:schedule_manage), stop offering a report (m28:report_manage), retire an indicator (m28:metric_manage).
 `schedules/${uuid}/enabled`, `reports/${uuid}/retirement`, `metrics/${uuid}/retirement`,
 // Drawing 18: calculate an indicator now (m28:compute), ask for a correction (m28:stat_correction), retire a form version (m28:stat_template_manage).
 `metrics/${uuid}/values`, `stat-corrections/${uuid}/request`, `stat-templates/${uuid}/retirement`
].map(re);
// A statistical report carries its snapshot of rows, which is larger than every other request body.
const SNAPSHOT_ROUTE = re(`stat-reports(?:/${uuid}/(?:content|revision))?`);
// A new form version carries its layout, which the service accepts up to 512 KB; the name and revision come with it.
const TEMPLATE_ROUTE = re("stat-templates");
/** The largest request body the proxy reads: 2 MB for a report snapshot, 640 KB for a form layout, 32 KB for everything else. */
export function requestBodyLimit(method: string, path: string): number {
 if (method !== "POST") return 32 * 1024;
 return SNAPSHOT_ROUTE.test(path) ? 2 * 1024 * 1024 : TEMPLATE_ROUTE.test(path) ? 640 * 1024 : 32 * 1024;
}
export function isAllowed(method: string, path: string): boolean {
 if (method === "GET") return GET_ROUTES.some(r => r.test(path));
 if (method === "POST") return POST_ROUTES.some(r => r.test(path));
 return false;
}
// Five segments at most: the outcome of a DHIS2 transmission is stat-reports/{id}/transmission/{id}/outcome. The exact shapes are still those above.
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 5 &&
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set(["domain", "metricKey", "from", "to", "status", "page", "size", "limit", "pageId", "type", "area",
 // Official report forms by report type and period; the rows of a report read in pages, or its record without them.
 "reportType", "period", "offset", "withContent",
 // The history of the settings: a period, a person and a page.
 "staff"
]);
export function safeQuery(search: URLSearchParams): URLSearchParams | null {
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
