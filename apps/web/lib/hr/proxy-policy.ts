// Allow-list for the M24 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 "facility-settings",
 "me/workday","gate/access","me/leave","me/payslips",
 "me/profile","profile-reviews","staff-directory",`staff/${uuid}/profile`,
 "organisation", "payment-account-changes", "staff", `staff/${uuid}`, "changes", "shift-templates", "rosters", `rosters/${uuid}`, `rosters/${uuid}/check`, "roster-swaps",
 "attendance", "attendance/overlaps", "leave-requests", `leave-balances/${uuid}`, "leave-policy", "rule-sets", "periods", `periods/${uuid}/adjustments`, "runs", `runs/${uuid}`,
 `runs/${uuid}/payments`, `runs/${uuid}/reconciliation`,
 // read-only lists for the drawn HR screens
 "contracts", "credentials", "badges", `staff/${uuid}/account-link`, "roster-revisions", "attendance/imports", "overtime",
 "visitors/on-site", "visitors/blocked",
 // V510 staff records register
 "staff-records",
 // payroll registers V525-V529
 "advances", `advances/${uuid}`, "part-month-pay", `part-month-pay/${uuid}`, "final-settlements", `final-settlements/${uuid}`, "pay-questions", `pay-questions/${uuid}`,
 // payroll registers V520-V522
 "bank-layouts", `bank-layouts/${uuid}`, "payment-methods", `runs/${uuid}/payment-methods`, "pay-grades", `pay-grades/${uuid}`
].map(re);
const POST_ROUTES = [
 "facility-settings/[a-z][a-z0-9_]{2,59}", "facility-settings/[a-z][a-z0-9_]{2,59}/decision",
 "me/profile","me/credentials","me/leave-requests",`me/credentials/${uuid}/withdraw`,"me/account-link",`credentials/${uuid}/decision`,`account-links/${uuid}/decision`,
 "gate/intent","gate/punch",`staff/${uuid}/badge`,`staff/${uuid}/badge/revoke`,
 "departments", "positions", "staff", `staff/${uuid}/changes`, `changes/${uuid}/decision`, "changes/apply-due", `staff/${uuid}/contracts`, `contracts/${uuid}/decision`,
 `staff/${uuid}/payment-account`, `payment-account-changes/${uuid}/decision`, "shift-templates", "coverage", "rosters", `rosters/${uuid}/shifts`, `shifts/${uuid}/remove`, `shifts/${uuid}/overtime-authorization`,
 `rosters/${uuid}/(?:submit|review|revise)`, "roster-swaps", `roster-swaps/${uuid}/decision`, "attendance", "attendance/import", `attendance/${uuid}/(?:dispute|correction|decision)`, "leave-requests",
 `leave-requests/${uuid}/decision`, "leave-types", "holidays", "rule-sets", `rule-sets/${uuid}/decision`, "periods", `periods/${uuid}/runs`, "adjustments",
 `adjustments/${uuid}/decision`, `runs/${uuid}/(?:submit|decision|reversal|export|payments|reconcile)`, `payments/${uuid}/confirmation`,
 "staff-records", `staff-records/${uuid}/steps`,
 // payroll registers V525-V529
 "advances", `advances/${uuid}/(?:decision|stop|repayments)`, "part-month-pay", `part-month-pay/${uuid}/check`, "final-settlements", `final-settlements/${uuid}/(?:check|decision)`,
 "pay-questions", `pay-questions/${uuid}/answer`,
 // payroll registers V520-V522
 "bank-layouts", `bank-layouts/${uuid}/(?:decision|retire)`, `staff/${uuid}/payment-method`, "pay-grades", `pay-grades/${uuid}/(?:changes|decision)`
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
const QUERY_KEYS = new Set(["q", "departmentId", "status", "page", "size", "staffId", "from", "to", "kind", "expiringWithinDays"]);
export function safeQuery(search: URLSearchParams, path?: string): URLSearchParams | null {
 const out = new URLSearchParams();
 if(path&&(path.startsWith("gate/")||/^staff\/[^/]+\/badge(?:\/revoke)?$/.test(path)))return search.size===0?out:null;
 for (const [k, v] of search.entries()) {
  if(path==="me/workday"){
   if(k!=="date"||out.has(k)||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;
   out.append(k,v);
   continue;
  }
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
