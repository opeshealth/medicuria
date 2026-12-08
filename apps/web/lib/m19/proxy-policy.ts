// Allow-list for the M19 browser-to-service proxy (pure functions, unit-tested). The M20 ledger routes
// (/ledger/invoices, /ledger/allocations) and everything else are deliberately NOT reachable from the browser.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const kind = "(?:currencies|ledger-accounts|system-accounts|tax-rates|charge-codes|tariff-prices|tender-types|clearance-policies|service-tariffs)";
const key = "[A-Za-z0-9_.:-]{1,40}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 `config/${kind}`, "print/templates", "verify", "accounts", `accounts/${uuid}`, `accounts/${uuid}/clearance`, "invoices", `invoices/${uuid}`, "disputes", "shifts", "payments", `payments/${uuid}`, "worklists/(?:unpaid|uninvoiced|unpriced|patient-debt)",
 `folios/${uuid}`, "deposits", `payments/${uuid}/receipt`, "refunds", "ledger/trial-balance", "ledger/journals", "ledger/statements", "ledger/aging", "expenses", "reconciliations"
].map(re);
const POST_ROUTES = [
 `config/${kind}`, `config/${kind}/${key}/(?:approve|retire)`, "print/templates", `print/templates/${uuid}/(?:approve|retire)`, "accounts", `accounts/${uuid}/(?:close|invoices|visit|coverages)`, `coverages/${uuid}/(?:decision|revoke)`, "charges", `charges/${uuid}/(?:discount|post|reverse)`,
 `invoices/${uuid}/(?:issue|cancel|disputes|credit-note|allocations)`, `disputes/${uuid}/resolve`, "shifts", `shifts/${uuid}/close`, "payments", "payments/batch", "payments/manual",
 `payments/${uuid}/(?:lookup|refunds|receipt/print|verification)`, "folios/census-accrue", `folios/${uuid}/(?:deposits|interim-bill|bed-accrual)`, `print/deposits/${uuid}`, `print/shifts/${uuid}`, `print/invoices/${uuid}`, `print/refunds/${uuid}`, `print/accounts/${uuid}/(?:statement|preview-summary|discharge-receipt)`, "print/ledger/statements", `print/expenses/${key}`, `refunds/${uuid}/(?:decision|settle)`,
 "ledger/journals", "expenses", `expenses/${key}/(?:approve|pay)`, "reconciliations", `reconciliations/${key}/close`
].map(re);
export function isAllowed(method: string, path: string): boolean {
 if (method === "GET") return GET_ROUTES.some(r => r.test(path));
 if (method === "POST") return POST_ROUTES.some(r => r.test(path));
 return false;
}
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 4 &&
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set(["status", "limit", "offset", "invoiceId", "sourceType", "sourceId", "from", "to", "journal", "accountCode", "period", "q", "kind", "doc", "sig", "category"]);
export function safeQuery(search: URLSearchParams): URLSearchParams | null {
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
