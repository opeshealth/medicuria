// Allow-list for the M28 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
// Ingestion, source credentials, rebuild, quarantine and metric computation are service-to-service concerns and are NOT reachable from a browser.
// Source registration, approval, pause and the worker settings are forwarded like the definitions below.
// Definition authoring and approval are forwarded; the service enforces m28 permissions and that a different person approves.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 "facility-settings",
 "freshness", "metrics", "metric-values", "dashboard", "cell-aggregates", "reports", "runs", `runs/${uuid}`, "exports", "suppression-policies", "sources", "feed-settings",
 "programme-indicators"
].map(re);
const POST_ROUTES = [
 "facility-settings/[a-z][a-z0-9_]{2,59}",
 `reports/${uuid}/runs`, `runs/${uuid}/exports`, `exports/${uuid}/decision`, `exports/${uuid}/download`, "runs/process", "suppression-policies", `suppression-policies/${uuid}/decision`,
 "metrics", `metrics/${uuid}/decision`, "reports", `reports/${uuid}/decision`, `reports/${uuid}/schedule`,
 "sources", `sources/${uuid}/verification`, `sources/${uuid}/suspension`, `sources/${uuid}/resubmission`, "feed-settings",
 // Programme indicator values of the programme pages; the service requires m28:compute and the domain read, and reads only ACTIVE definitions.
 `programme-indicators/${uuid}/values`
].map(re);
export function isAllowed(method: string, path: string): boolean {
 if (method === "GET") return GET_ROUTES.some(r => r.test(path));
 if (method === "POST") return POST_ROUTES.some(r => r.test(path));
 return false;
}
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 3 &&
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set(["domain", "metricKey", "from", "to", "status", "page", "size", "limit", "pageId"]);
export function safeQuery(search: URLSearchParams): URLSearchParams | null {
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
