// Allow-list for the M24 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 "facility-settings", "facility-settings/history",
 "me/workday","gate/access","me/leave","me/payslips","me/documents",
 "me/profile","profile-reviews","staff-directory","staff-names",`staff/${uuid}/profile`,
 // A person's shifts, clock records, absences and leave in a period (staff file: timetable and weekly summary)
 `staff/${uuid}/work`,
 // V1544, V1545 the pay part of a staff file, the identity shown when an account is prepared, the latest activity of HR
 `staff/${uuid}/pay-file`, `staff/${uuid}/onboarding-identity`, "activity",
 "organisation", "payment-account-changes", "staff", `staff/${uuid}`, "changes", "shift-templates", "rosters", `rosters/${uuid}`, "rosters/shifts", `rosters/${uuid}/check`, "roster-swaps",
 "attendance", "attendance/overlaps", "on-duty/now", "staff-figures", "decisions/mine", "establishment", "leave-requests", `leave-balances/${uuid}`, "leave-policy", "rule-sets", "periods", `periods/${uuid}/adjustments`, `periods/${uuid}/preview`, "runs", `runs/${uuid}`,
 `runs/${uuid}/payments`, `runs/${uuid}/reconciliation`,
 // read-only lists for the drawn HR screens
 "contracts", "credentials", "badges", `staff/${uuid}/account-link`, "roster-revisions", "attendance/imports", "overtime", `overtime/${uuid}/payers`,
 "visitors/on-site", "visitors/passes", "visitors/passes/[A-Z0-9-]{4,32}", "visitors/blocked",
 // V510 staff records register (V535 adds the exit and HR-office lists); a person's own letter and data requests
 "staff-records", `staff-records/${uuid}`, "me/staff-records",
 // payroll registers V525-V529
 "advances", `advances/${uuid}`, "part-month-pay", `part-month-pay/${uuid}`, "final-settlements", `final-settlements/${uuid}`, "pay-questions", `pay-questions/${uuid}`,
 // payroll registers V520-V522
 "bank-layouts", `bank-layouts/${uuid}`, "payment-methods", `runs/${uuid}/payment-methods`, "pay-grades", `pay-grades/${uuid}`,
 // V736 own staff card token; V737 a person's grade and step
 "me/photo", `staff/${uuid}/photo`, "staff-photos", "staff-photos/waiting",
 "me/card", `staff/${uuid}/card`, `staff/${uuid}/grade-assignments`, "me/workspace", "domain-steps", "payments", `staff/${uuid}/onboarding`,
 // V761 allowance types, overtime rates, declarations; payroll report figures
 "allowance-types", `allowance-types/${uuid}`, "overtime-rates", `overtime-rates/${uuid}`, "declarations", `declarations/${uuid}`, "payroll-reports/summary", `runs/${uuid}/declaration-return`, `runs/${uuid}/journal`,
 // V1461 a person's own requests (attendance correction, pay query) through the self-requests service
 "me/requests",
 // V1560 what the person can pick in such a request, and the overtime asked for or entered
 "me/request-choices", "overtime/requests",
 // the same requests for the person who decides them (kinds by right, checked by the service)
 "self-requests",
 // V1520 departments with their head in force
 "departments/heads",
 // V1538 my departments, a department's staff and history of heads, what is still missing, rosters waiting for my approval
 "me/departments", "departments/gaps", `departments/${uuid}/staff`, `departments/${uuid}/lead-history`, "rosters/awaiting-approval",
 // V1539 people who leave
 "leavings", `leavings/${uuid}`, `staff/${uuid}/leaving`, `staff/${uuid}/removal`,
 // V1571 proposed removals and what else waits for a picked leader; who stands in for the director
 "staff-removals", "pending-decisions", "director-stand-ins",
 // V1500 attachments of a pay record (upload and download go through app/api/hr/pay-attachments, which allows larger bodies)
 "pay-attachments/(?:runs|adjustments|advances|settlements|declarations|periods|payments|part-month|pay-questions)/[A-Za-z0-9._:|-]{1,120}"
].map(re);
const POST_ROUTES = [
 "establishment/proposals", `establishment/proposals/${uuid}/decision`,
 // V1520 head of department: name one, and the second person's decision when the hospital asks for one
 `departments/${uuid}/head`, `department-head-changes/${uuid}/decision`,
 // V1538 assistant head, and the onboarding choice of department and post
 `departments/${uuid}/assistant`, `departments/${uuid}/assistant/end`, `department-assistant-changes/${uuid}/decision`, `staff/${uuid}/department-role`,
 // V1539 people who leave
 `staff/${uuid}/removal`, `staff-removals/${uuid}/decision`, `staff/${uuid}/credentials`,
 "director-stand-ins", `director-stand-ins/${uuid}/end`,
 `staff/${uuid}/leaving`, `leavings/${uuid}/(?:decision|urgent|vacate-shifts|cancel|complete|ask-access-again|open-work)`, `leavings/${uuid}/steps/[A-Z_]{4,16}`,
 "facility-settings/[a-z][a-z0-9_]{2,59}", "facility-settings/[a-z][a-z0-9_]{2,59}/decision",
 "me/profile","me/credentials","me/leave-requests",`me/credentials/${uuid}/withdraw`,"me/account-link","me/payment-account","me/staff-records",`credentials/${uuid}/decision`,`account-links/${uuid}/decision`,`staff/${uuid}/account-link`,
 "me/requests","overtime/requests",`self-requests/${uuid}/decision`,`me/leave-requests/${uuid}/withdraw`,`me/staff-records/${uuid}/steps`,"me/advances",
 "gate/intent","gate/punch",`staff/${uuid}/badge`,`staff/${uuid}/badge/revoke`,
 "departments", "positions", "staff", `staff/${uuid}/changes`, `changes/${uuid}/decision`, "changes/apply-due", `staff/${uuid}/contracts`, `contracts/${uuid}/decision`,
 `staff/${uuid}/payment-account`, `staff/${uuid}/details`, `staff/${uuid}/hire-date`, `payment-account-changes/${uuid}/decision`, "shift-templates", "coverage", "rosters", `rosters/${uuid}/shifts`, `shifts/${uuid}/remove`, `shifts/${uuid}/overtime-authorization`,
 `rosters/${uuid}/(?:submit|review|revise|copy-last-week)`, "roster-swaps", `roster-swaps/${uuid}/decision`, "attendance", "attendance/import", `attendance/${uuid}/(?:dispute|correction|decision)`, "leave-requests",
 `leave-requests/${uuid}/(?:decision|end)`, "leave-types", "holidays", "rule-sets", `rule-sets/${uuid}/decision`, "periods", `periods/${uuid}/runs`, "adjustments",
 `adjustments/${uuid}/(?:decision|stop)`, `runs/${uuid}/(?:submit|check|decision|held-pay/approval|reversal|export|payments|reconcile)`, `payments/${uuid}/confirmation`,
 "staff-records", `staff-records/${uuid}/steps`,
 // payroll registers V525-V529
 "advances", `advances/${uuid}/(?:decision|stop|repayments)`, "part-month-pay", `part-month-pay/${uuid}/check`, "final-settlements", `final-settlements/${uuid}/(?:check|decision|payment)`,
 "pay-questions", `pay-questions/${uuid}/answer`,
 // payroll registers V520-V522
 "bank-layouts", `bank-layouts/${uuid}/(?:decision|retire)`, `staff/${uuid}/payment-method`, "pay-grades", `pay-grades/${uuid}/(?:changes|decision)`,
 // V736 card issue and revoke; V737 a person's grade and step
 // V800 drawn steps; visitor passes (issue, revoke by id, check-in and check-out by pass code)
 `positions/${uuid}/(?:freeze|unfreeze)`, `contracts/${uuid}/end`, `departments/${uuid}/close`, `domain-steps/${uuid}/decision`,
 `shift-templates/${uuid}/(?:retire|activate)`,
 // V801 remaining drawn steps
 `staff/${uuid}/onboarding`, `staff/${uuid}/onboarding/steps`, `roster-swaps/${uuid}/accept`, `shifts/${uuid}/overtime-(?:worked|paid)`, `payments/${uuid}/resend`,
 `changes/${uuid}/apply`, `advances/${uuid}/pay-out`, `contracts/${uuid}/renew`, `credentials/${uuid}/renew`, `periods/${uuid}/lock`, "visitors/passes", `visitors/passes/${uuid}/revoke`, "visitors/passes/[A-Z0-9-]{4,32}/check-(?:in|out)",
 // The gate's list of people not allowed in (m24:visitor_block).
 "visitors/blocked", `visitors/blocked/${uuid}/remove`,
 "me/photo", "me/photo/remove", `staff/${uuid}/photo`, `staff/${uuid}/photo/(?:remove|decision)`,
 `staff/${uuid}/card`, `staff/${uuid}/card/revoke`, `staff/${uuid}/profile`, "me/workspace", `staff/${uuid}/grade-assignments`, `grade-assignments/${uuid}/decision`,
 // V761 allowance types, overtime rates, declarations
 "allowance-types", `allowance-types/${uuid}/decision`, "overtime-rates", `overtime-rates/${uuid}/decision`, "declarations", `declarations/${uuid}/filing`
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
const QUERY_KEYS = new Set(["q", "departmentId", "status", "page", "size", "staffId", "from", "to", "kind", "expiringWithinDays",
 // The history of the settings: a period, a person and a page.
 "staff", "offset", "limit"
]);
const PHOTO_IDS = new RegExp(`^${uuid}(?:,${uuid}){0,49}$`);
/** Largest body of a change: a photo of a member of staff is a file (10 MB at most, the highest value of staff_photo_max_bytes, as base64). */
export const bodyLimit = (path: string) => /^(?:me|staff\/[^/]+)\/photo$/.test(path) ? 14_100_000 : 32768;
/** The question a browser may send with an HR route, or null to refuse it. Gate and badge routes take none. The staff search
 * asks in the body of POST /api/hr/search/staff (inBody), like the patient search. */
export function safeQuery(search: URLSearchParams, path?: string, inBody = false): URLSearchParams | null {
 if(path==="staff"&&!inBody&&search.has("q"))return null;
 const out = new URLSearchParams();
 if(path&&(path.startsWith("gate/")||/^staff\/[^/]+\/badge(?:\/revoke)?$/.test(path)))return search.size===0?out:null;
 for (const [k, v] of search.entries()) {
  if(path==="me/workday"){
   if(k!=="date"||out.has(k)||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;
   out.append(k,v);
   continue;
  }
  // The staff list with each person's sex: asked for by the reports only.
  if(path==="staff"&&k==="includeSex"){
   if(out.has(k)||v!=="true")return null;
   out.append(k,v);
   continue;
  }
  // The small photos of one page of staff: up to 50 staff files.
  if(path==="staff-photos"){
   if(k!=="ids"||out.has(k)||!PHOTO_IDS.test(v))return null;
   out.append(k,v);
   continue;
  }
  // Who is on shift one day (own department when no unit is sent): a calendar day and a department code, nothing else.
  if(path==="rosters/shifts"){
   if(out.has(k)||!(k==="date"&&/^\d{4}-\d{2}-\d{2}$/.test(v)||k==="unit"&&/^[A-Za-z0-9_-]{1,40}$/.test(v)))return null;
   out.append(k,v);
   continue;
  }
  // The payroll report covers a number of months (the service accepts 1 to 36).
  if(path==="payroll-reports/summary"){
   if(k!=="months"||out.has(k)||!/^(?:[1-9]|[12]\d|3[0-6])$/.test(v))return null;
   out.append(k,v);
   continue;
  }
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
