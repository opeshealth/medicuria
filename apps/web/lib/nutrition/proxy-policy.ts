// Allow-list for the M26 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");

const GET_ROUTES = [
 "facility-settings", "facility-settings/history",
 "worklist", `worklist/${uuid}`, "orders", `orders/${uuid}`, `orders/${uuid}/history`,
 "batches", `batches/${uuid}`, "trays", "trays/awaiting", `trays/${uuid}`, "incidents",
 "substitutions",
 // PA-15 / R-W6-02: print data models (sample only: the templates are not approved, the service marks them not issuable).
 `print/orders/${uuid}`, `print/trays/${uuid}`
].map(re);
const POST_ROUTES = [
 "facility-settings/[a-z][a-z0-9_]{2,59}", "facility-settings/[a-z][a-z0-9_]{2,59}/decision",
 "orders", `orders/${uuid}/(?:approve|amend|cancel|revoke)`, "orders/expiry-sweep",
 "batches", `batches/${uuid}/(?:release|prepared|dispatch-approval|refresh|cancel)`,
 "substitutions", `substitutions/${uuid}/decision`,
 "trays", `trays/${uuid}/(?:dispatch|deliver|acknowledge|return|replace|exceptions)`,
 `incidents/${uuid}/(?:escalate|resolve)`,
 // Drawing 18: a ward fasting entry, its update and closing a discharged patient's diet record (m26:order_prescribe, checked by the service).
 "fasting", `fasting/${uuid}/update`, `patients/${uuid}/diet-closure`
].map(re);

/** The browser never reaches the feed endpoints: those belong to the integration principal only. */
export function isAllowed(method: string, path: string): boolean {
 if (method === "GET") return GET_ROUTES.some(r => r.test(path));
 if (method === "POST") return POST_ROUTES.some(r => r.test(path));
 return false;
}
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 4 &&
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set([
 "ward", "mealStatus", "orderStatus", "allergy", "fasting", "exception", "q", "sort", "dir", "page", "size", "patientRef", "status",
 // The history of the settings: a period, a person and a page.
 "from", "to", "staff", "offset", "limit"
]);
/** The question a browser may send, or null to refuse it. The worklist search asks in the body of
 * POST /api/nutrition/search/worklist (inBody), like the patient search. */
export function safeQuery(search: URLSearchParams, path?: string, inBody = false): URLSearchParams | null {
 if (path === "worklist" && !inBody && search.has("q")) return null;
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
