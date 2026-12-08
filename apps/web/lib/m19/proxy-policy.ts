// Allow-list for the M19 browser-to-service proxy (pure functions, unit-tested). The M20 ledger routes
// (/ledger/invoices, /ledger/allocations) and everything else are deliberately NOT reachable from the browser.
// Every route listed here has a handler in BillingApi.java or PrintApi.java (checked both ways by tests/m19_billing_frontend.test.mjs),
// so no screen can call a route the service does not serve. "settings" is the one exception: the proxy sends it to the M19 facility settings.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const kind = "(?:currencies|ledger-accounts|system-accounts|tax-rates|charge-codes|tariff-prices|tender-types|clearance-policies|service-tariffs)";
const key = "[A-Za-z0-9_.:-]{1,40}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 `config/${kind}`, "print/templates", "verify", "settings", "me", "worklists/discount-requests", "accounts", `accounts/${uuid}`, `accounts/${uuid}/clearance`, "invoices", `invoices/${uuid}`, "disputes", "shifts", "payments", `payments/${uuid}`,
 "worklists/(?:unpaid|uninvoiced|unpriced|patient-debt)", `payments/${uuid}/receipt`, "refunds", "ledger/trial-balance", "ledger/journals"
].map(re);
const POST_ROUTES = [
 `config/${kind}`, `config/${kind}/${key}/(?:approve|retire)`, "print/templates", `print/templates/${uuid}/(?:approve|retire)`, "accounts", `accounts/${uuid}/(?:close|invoices|visit|coverages)`, `coverages/${uuid}/(?:decision|revoke)`, "charges", `charges/${uuid}/(?:discount|discount/decision|post|reverse)`,
 `invoices/${uuid}/(?:issue|cancel|disputes)`, `disputes/${uuid}/resolve`, "shifts", `shifts/${uuid}/(?:submit|close)`, "payments", "payments/batch",
 `payments/${uuid}/(?:lookup|refunds|receipt/print|verification)`, `print/invoices/${uuid}`, `print/shifts/${uuid}`, `print/credit-notes/${uuid}`, "print/statements",
 "print/charge-requests", `print/advance-acknowledgments/${uuid}`, `print/cash-authorizations/${uuid}`, "print/daily-reports", `refunds/${uuid}/(?:decision|settle)`,
 "settings/[a-z][a-z0-9_]{1,63}"
].map(re);
export function isAllowed(method: string, path: string): boolean {
 if (method === "GET") return GET_ROUTES.some(r => r.test(path));
 if (method === "POST") return POST_ROUTES.some(r => r.test(path));
 return false;
}
/** The service path a browser path is sent to: the M19 billing routes, except "settings" and "settings/{key}", which are the M19 facility settings. */
export function upstreamPath(path: string): string {
 if (path === "settings" || path.startsWith("settings/")) return "/api/v1/operations/M19/facility-settings" + path.slice("settings".length);
 return "/api/v1/operations/M19/billing/" + path;
}
/** Facility settings read the command id from the body, not a header: the proxy puts the request's Idempotency-Key there, so one decision is one command. */
export function isSettingsChange(method: string, path: string): boolean {
 return method === "POST" && path.startsWith("settings/");
}
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 4 &&
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set(["status", "limit", "offset", "invoiceId", "sourceType", "sourceId", "kind", "accountCode", "doc", "sig"]);
export function safeQuery(search: URLSearchParams): URLSearchParams | null {
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
