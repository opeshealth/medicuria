// Allow-list for the M19 browser-to-service proxy (pure functions, unit-tested). The M20 ledger routes
// (/ledger/invoices, /ledger/allocations) and everything else are deliberately NOT reachable from the browser.
// Every route listed here has a handler in BillingApi, PrintApi, ExpenseApi, LedgerReportApi, InvoiceAdjustmentApi, CorrectionRequestApi, ServicePaymentsApi, FormerPaymentApi, StoresJournalImportApi, RelayApi or DepositApi (checked both ways by tests/m19_billing_frontend.test.mjs),
// so no screen can call a route the service does not serve. "settings" is the one exception: the proxy sends it to the M19 facility settings.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const kind = "(?:currencies|ledger-accounts|system-accounts|tax-rates|charge-codes|tariff-prices|tender-types|clearance-policies|service-tariffs)";
const key = "[A-Za-z0-9_.:-]{1,40}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 `config/${kind}`, `config/${kind}/page`, "price-list", "price-list/new-item", "price-list/item-changes", "consultation-fees/setup", "print/templates", "verify", "settings", "me", "worklists/discount-requests", "accounts", `accounts/${uuid}`, `accounts/${uuid}/clearance`, "invoices", `invoices/${uuid}`, "disputes", "shifts", "payments", "payments/totals", `payments/${uuid}`,
 "worklists/(?:unpaid(?:/mark)?|uninvoiced|unpriced|without-price|quantity-missing|cancelled-services|patient-debt|consultation-fees|cancellation-requests|correction-requests|insurer-shares|uncleared-settlements|coverage-requests)", `payments/${uuid}/receipt`, "refunds", "refunds/totals", "ledger/trial-balance", "ledger/cash-and-bank", "ledger/journals", `folios/${uuid}`, "deposits",
 "ledger/statements", "ledger/aging", "expenses", `expenses/${uuid}`, "reconciliations", "deposit-refunds", `invoices/${uuid}/credit-notes`, "credit-notes", "ledger/periods", "ledger/transfers", "ledger/(?:subledger|export|checks)", `deposits/${uuid}/applications`, "ledger/movements/[A-Za-z0-9_.:-]{1,40}", "print/documents", `print/documents/${uuid}`, "lab-test-prices", "medicine-prices", "tariff-prices", "director-fees", "lab-money", "lab-payment", "payment-states",
 // Pharmacy batch cost and margin (PharmacyBatchCostApi, contract medicuria-operations-m19-batch-cost-v1); m19:read.
 "batch-cost",
 // Pharmacy prescription payment and cover (PharmacyCoverApi, contract medicuria-operations-m19-pharmacy-cover-v1); m19:read.
 "pharmacy-cover",
 // Inpatients whose bed waits for the cashier (V1325); billing readers, and the jobs that may release a patient.
 "discharges/waiting",
 // What a patient record still holds before a merge closes it (MergeCheckApi, contract medicuria-merge-check-v1); numbers only, m19:merge_check.
 `merge-check/${uuid}`,
 // What a patient paid in the hospital's former system (FormerPaymentApi): history, for reading only; m19:read.
 `former-payments/${uuid}`,
 // Stock journals waiting for the ledger (StoresJournalImportApi) and billing messages by state (RelayApi); m19:read.
 "ledger/stores-journal", "relay/deliveries"
].map(re);
const POST_ROUTES = [
 // The import by hand (m19:post) and sending a failed message again (m19:relay_admin). Who receives messages is never set from the browser.
 "ledger/stores-journal/import", `relay/deliveries/${uuid}/requeue`,
 `discharges/${uuid}/release`,
 `config/${kind}`, `config/${kind}/${key}/(?:approve|retire)`, `price-list/items/${key}/change`, `price-list/item-changes/${uuid}/decision`, "print/templates", "print/templates/(?:prepare|approve)", `print/templates/${uuid}/(?:approve|retire)`, "accounts", `accounts/${uuid}/(?:close|invoices|visit|coverages|payable-invoice)`, `coverages/${uuid}/(?:decision|revoke)`, "charges", `charges/${uuid}/(?:discount|discount/decision|post|reverse)`,
 `invoices/${uuid}/(?:issue|cancel|disputes)`, `disputes/${uuid}/resolve`, "shifts", `shifts/${uuid}/(?:submit|close)`, "payments", "payments/batch", "payments/bills",
 `payments/${uuid}/(?:lookup|refunds|receipt/print|verification|not-received)`, `print/invoices/${uuid}`, `print/shifts/${uuid}`, `print/credit-notes/${uuid}`, "print/statements",
 "print/charge-requests", `print/advance-acknowledgments/${uuid}`, `print/cash-authorizations/${uuid}`, "print/daily-reports", `refunds/${uuid}/(?:decision|settle)`,
 "settings/[a-z][a-z0-9_]{1,63}", `settings/proposals/${uuid}/decision`, `consultation-fees/${uuid}/collect`, "folios/census-accrue", `folios/${uuid}/(?:bed-accrual|deposits|interim-bill)`,
 `invoices/${uuid}/allocations`, "ledger/journals", "expenses", `expenses/${uuid}/(?:first-signature|approve|refuse|pay)`, "reconciliations", `reconciliations/${uuid}/close`,
 `print/deposits/${uuid}`, `print/refunds/${uuid}`, `print/accounts/${uuid}/(?:statement|preview-summary|discharge-receipt)`, "print/ledger/statements", `print/expenses/${uuid}`,
 `deposits/${uuid}/(?:applications|refunds|verification|not-received)`, `deposit-refunds/${uuid}/(?:decision|settle)`, `deposit-applications/${uuid}/release`,
 `accounts/${uuid}/discount-requests`, `invoices/${uuid}/cancellation-requests`, `invoices/${uuid}/credit-note`, `cancellation-requests/${uuid}/decision`, `correction-requests/${uuid}/decision`, "payments/manual",
 "ledger/periods", "ledger/periods/reopen", `ledger/period-steps/${uuid}/decision`, "ledger/transfers", `ledger/journals/${uuid}/reverse`, `invoices/${uuid}/allocations/percent`, `invoices/${uuid}/allocations/${uuid}/(?:settle|release|write-off|clear-settlement)`,
 `print/exit-passes/${uuid}`, `print/proformas/${uuid}`, `print/instalment-plans/${uuid}`, `print/exemption-certificates/${uuid}`, `print/eligibility-slips/${uuid}`, `print/billetage/${uuid}`, `print/deposit-slips/${uuid}`, `print/transfer-slips/${uuid}`, "print/cash-book", `print/petty-cash-vouchers/${uuid}`, "print/aged-balances", `print/bank-reconciliation-statements/${uuid}`, "print/insurer-batch-statements", "print/remittances", "print/price-lists", `print/prior-authorizations/${uuid}`, `print/claim-forms/${uuid}`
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
/** A print that names a member of staff (the cashier, who printed): billing is sent the person's own HR token with it, so the paper has the name.
 * The cashier's own receipt print (payments/{id}/receipt/print) is one of them: without the token its receipt named nobody. Templates name nobody. */
export const namesStaff = (path: string): boolean => path.startsWith("print/") && !path.startsWith("print/templates") || /^payments\/[^/]+\/receipt\/print$/.test(path);
/** Facility settings read the command id from the body, not a header: the proxy puts the request's Idempotency-Key there, so one decision is one command. */
export function isSettingsChange(method: string, path: string): boolean {
 return method === "POST" && path.startsWith("settings/");
}
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 5 && // the longest route has five parts: invoices/{id}/allocations/{id}/settle
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set(["status", "unchecked", "limit", "offset", "invoiceId", "sourceType", "sourceId", "kind", "accountCode", "doc", "sig", "view", "currency", "asOf", "from", "to", "days", "batch", "product", "patient", "dispense", "account", "item", "ref",
 // Price list and paged configuration lists: the search, its filters and its cursor.
 "q", "group", "chargeCode", "sourceKind", "inForce", "sort", "dir", "after", "name",
 // Billing messages by delivery state.
 "state"]);
/**
 * Lists that are searched by a patient's name, a phone number or a receipt number. Typed words never stand in an address (browser history,
 * server records), so these lists take them only in the body of POST /api/billing-and-cashier/search/{list}; in an address "q" is refused.
 */
export const SEARCHED_LISTS = ["accounts", "invoices", "payments", "deposits", "charges"] as const;
export type SearchedList = typeof SEARCHED_LISTS[number];
export const isSearchedList = (path: string): path is SearchedList => (SEARCHED_LISTS as readonly string[]).includes(path);
/** The service list behind a searched list. "charges" are the charges not yet on an invoice: a worklist on the service, one word in the web route. */
export const searchedPath = (list: SearchedList): string => list === "charges" ? "worklists/uninvoiced" : list;
/** The body of such a search as the question for the service, or null when it holds anything but the words and the part of the list to read. */
export function searchQuestion(body: unknown): URLSearchParams | null {
 if (!body || typeof body !== "object" || Array.isArray(body)) return null;
 const { q, offset = 0, limit = 50, ...other } = body as Record<string, unknown>;
 if (Object.keys(other).length || typeof q !== "string" || !q.trim() || q.length > 80 || /[\u0000-\u001f]/.test(q)) return null;
 if (!Number.isInteger(offset) || Number(offset) < 0 || !Number.isInteger(limit) || Number(limit) < 1 || Number(limit) > 200) return null;
 return new URLSearchParams({ q: q.trim(), offset: String(offset), limit: String(limit) });
}
export function safeQuery(search: URLSearchParams, path = ""): URLSearchParams | null {
 if ((isSearchedList(path) || path === searchedPath("charges")) && search.has("q")) return null;
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > (k === "name" ? 240 : 80) || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
/**
 * Routes the billing screens (ledger, patient folios, cash office) call that BillingApi/PrintApi do not serve yet. They are NOT
 * allowed through the proxy: the screens show the refusal instead of a result. Each needs a server route before it is added above.
 */
export const AWAITING_SERVER_ROUTES: readonly string[] = [
 // Empty since the drawn-parity build: payments/manual (direct payment) and invoices/{id}/credit-note are served and allowed above.
]
