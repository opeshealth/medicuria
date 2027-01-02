// Director overview (drawing 12-director): audit card reads the audit service; the director jobs hold read-only audit and the gov:* registers.
// Run: node --test apps/web/components/analytics/director/director-overview.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8");
// The workspace is one frame and one file per page: the checks read all of it, so a text that must not appear is refused in every file.
const ws=["DirectorWorkspace.tsx","shared.tsx","decisions.ts","data.tsx","pieces.tsx","documents.tsx","Forms.tsx","context.ts","Home.tsx","Approvals.tsx","Money.tsx","Activity.tsx","Departments.tsx","Staff.tsx",
 "Supplies.tsx","Quality.tsx","Actions.tsx","Announcements.tsx","Delegation.tsx","DirectorAccount.tsx","Reports.tsx","HospitalSettings.tsx","Help.tsx","DecideCard.tsx"].map(f=>read("./"+f)).join("\n");
const catalog=read("../../../../../deploy/synthetic/init/pilot-roles.catalog");
const audit=read("../../../lib/audit/proxy-policy.ts");

test("the audit card reads the latest events only on the quality page",()=>{
 assert.match(ws,/useAuditLatest\(view==="quality",again\)/);
 assert.match(ws,/\/api\/audit\/proxy\/events\?limit=10/);
 assert.match(audit,/getters=\["events"/);
});

test("the acting director and the deputy read the audit log only; the director also decides exports, holds and disposal, and asks for none",()=>{
 for(const j of ["hospitaldirector","actingdirector","deputydirector"]){
  const lines=catalog.split("\n").filter(l=>l.startsWith(j+"|"));
  const audit=lines.filter(l=>l.split("|")[1]==="audit").flatMap(l=>l.trim().split("|")[3].split(",")).sort();
  // Drawing 15 gives the hospital director these registers (24 December 2026); the two others only read, the acting director the evidence and hold registers too.
  assert.deepEqual(audit,["m34:read","m34:search","m34:activity_all",...(j==="hospitaldirector"?["m34:manifest_read","m34:export_review","m34:hold_read","m34:hold_place","m34:hold_rescind","m34:retention_review"]:j==="actingdirector"?["m34:manifest_read","m34:hold_read"]:[])].sort(),j);
  assert.ok(lines.some(l=>l.includes("gov:read")),j);
  assert.ok(!lines.some(l=>/m34:(retention_request|export_request)/.test(l)),j);
 }
 assert.ok(!catalog.split("\n").some(l=>l.startsWith("deputydirector|")&&l.includes("gov:actions_manage")));
});

test("money, supplies and staff cards read their own service only on their page",()=>{
 // The closings are those of the chosen period, and both the home and Money read them only for themselves (Reports prints them).
 assert.match(ws,/billing-and-cashier\/proxy\/shifts\?status=CLOSED"\+\(view!=="home"&&closeSpan\?"&from="/);
 assert.match(ws,/view==="home"\|\|forMoney&&!!closeSpan,listOf,tick\)/);assert.match(ws,/const forMoney=view==="money"\|\|view==="reports";/);
 assert.match(ws,/M22\/stores\/office\/par-levels\?limit=200",mayAsk\("stockItems"\)&&\(view==="supplies"/);
 assert.match(ws,/hr\/proxy\/leave-requests\?status=APPROVED&size=100",view==="staff"/);
 for(const j of ["hospitaldirector","actingdirector"]){
  // A job's grant lines may be merged into one line per service: check the set of grants, not the line.
  const grants=svc=>new Set(catalog.split("\n").filter(l=>l.startsWith(j+"|"+svc+"||")).flatMap(l=>l.trim().split("||")[1].split(",")));
  for(const g of ["m19:closings_read","m22:read","m21:read"])assert.ok(grants("operations").has(g),j+" "+g);
  assert.ok(grants("hr").has("m24:leave_read"),j);
 }
});

// V1220 (round 3): announcements, acting director and the director's own account are read and saved through the governance service.
const proxy=read("../../../app/api/operations/proxy/[...segments]/route.ts");
const contract=read("../../../../../contracts/openapi/medicuria-director-governance-v1.yaml");
const migration=read("../../../../../services/operations-core/db/migration/V1220__director_announcements_delegation_account.sql");

test("the new lists are read only on their own page, so no other view fetches them",()=>{
 assert.match(ws,/governance\/announcements",view==="announce"/);
 // The stand-in page reads the one list of HR (StandIns); only somebody who is acting reads the delegations, for the days of their own.
 assert.match(ws,/governance\/delegations",role==="acting",listOf,tick\)/);assert.match(ws,/<StandIns\b/);
 // The home reads the account too, for a job whose menu has it: an entry that waits for a second person is named there.
 assert.match(ws,/governance\/account-entries"\+\(acSkip[^\n]*\n\s+view==="account"\|\|view==="home"&&MENUS\[role\]\.includes\("account"\)/);
});

test("every change goes through the proxy with the csrf token and one command id per opened form",()=>{
 assert.match(ws,/"x-synq-ops-csrf":opsCsrf\(\)/);
 assert.match(ws,/cmdRef\.current=crypto\.randomUUID\(\);openForm/);
 assert.match(proxy,/governance\/\(\?:announcements\|delegations\|account-entries\|reports\)\$/);
 for(const p of ["/announcements:","/delegations:","/delegations/{id}/end:","/account-entries:","/account-entries/{id}/confirm:"])assert.ok(contract.includes(p),p);
});

test("amounts are sent in the currency's own minor units",()=>{
 assert.match(ws,/const d=currencyDigits\(currency\)/);
 // A correction keeps the currency of the entry it replaces.
 assert.match(ws,/const c=String\(old\?\.currency\?\?cur\)/);assert.match(ws,/toMinor\(v\.amount,c\)/);
});

test("the database refuses self-delegation, edits of the account and a self confirmation; FORCE RLS on every table",()=>{
 assert.match(migration,/CHECK\(delegate_id<>created_by\)/);
 assert.match(migration,/gov_account_entries_append_only BEFORE UPDATE OR DELETE/);
 assert.match(migration,/e\.recorded_by<>NEW\.confirmed_by/);
 assert.match(migration,/FORCE ROW LEVEL SECURITY/);
});

test("the drawn list bars search and sort instead of being disabled",()=>{
 for(const id of ["\"fu\"","\"ac\"","\"su\""])assert.ok(ws.includes("listBar("+id),id);
 assert.doesNotMatch(ws,/<select disabled><option>\{tr\("As listed"/);
});

// Round 3, second part: money summary from billing, the drawn tile labels, departments and reports bars, item pages and attachments.
const money=read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/billing/M19MoneyFigures.java");
const govApi=read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/DirectorGovernanceApi.java");
const v1221=read("../../../../../services/operations-core/db/migration/V1221__director_outgoing_reports.sql");

test("the money tiles are the four drawn ones and revenue and insurer debts come from billing through its api",()=>{
 assert.match(ws,/tr\("Cash received yesterday","Encaissements d’hier"\)/);
 assert.doesNotMatch(ws,/Cash received today/);
 assert.match(ws,/governance\/money-summary\?from=/);
 assert.match(money,/implements MoneyFigures/);
 assert.match(govApi,/MoneyFigures money/);
 assert.doesNotMatch(govApi,/m19_/);
});

test("departments and reports lists have the drawn search and sort bar",()=>{
 assert.ok(ws.includes('listBar("de"'));
 assert.ok(ws.includes('listBar("rp"'));
});

test("supplies, incident, report, approval and account pages keep their files in the V1240 store, director registers only",()=>{
 for(const r of ["director-supplies","director-incidents","director-reports","director-approvals","director-account"])assert.ok(ws.includes('reg="'+r+'"'),r);
 assert.match(govApi,/REGISTERS=Set\.of\("director-approvals","director-supplies","director-incidents","director-reports","director-account"\)/);
 assert.match(proxy,/governance\/records\/director-/);
});

test("a report leaves only after a different person approves it",()=>{
 assert.match(v1221,/decided_by<>created_by/);
 assert.match(v1221,/FORCE ROW LEVEL SECURITY/);
});

test("Approve and Refuse go to the module that owns the request, through its own proxy",()=>{
 for(const u of ["/api/operations/proxy/M21/items/","/first-signature","/api/operations/proxy/M22/stores/requests/","/api/billing-and-cashier/proxy/charges/","/api/billing-and-cashier/proxy/deposit-refunds/","/api/hr/proxy/leave-requests/","/api/hr/proxy/runs/","/held-pay/approval"])assert.ok(ws.includes(u),u);
 for(const w of ['PAYROLL_HELD_PAY:"M24-S06"',"Pay of an approver","Paie d’un approbateur"])assert.ok(ws.includes(w),w);
 assert.match(proxy,/M21\/procurement\/requisitions\/"\+uuid\+"\/first-signature\$/);
 assert.match(ws,/sendSave\(serviceOf\(url\),url,\{body,key,/); // the key goes in the Idempotency-Key header (lib/answer-lost.ts)
});

test("every change of a staff file that the service lists is named in both languages and has its decision",()=>{
 const java=read("../../../../../services/hr-payroll-core/src/main/java/org/medicuria/hr/PendingDecisionsApi.java"),domain=read("../../../../../services/hr-payroll-core/src/main/java/org/medicuria/hr/domain/Domain.java");
 const kinds=/enum ChangeKind\{([A-Z,]+)\}/.exec(domain)[1].split(",").sort();
 const listed=[.../STAFF_CHANGES=Map\.of\(([^)]+)\)/.exec(java)[1].matchAll(/"([A-Z]+)","(STAFF_[A-Z]+)"/g)];
 assert.deepEqual(listed.map(x=>x[1]).sort(),kinds,"no kind of change is left out");
 for(const [,,k] of listed){assert.ok(ws.includes('case "M24:'+k+'":'),k);assert.match(ws,new RegExp(k+':\\["[^"]+","[^"]+"\\]'));}
 // A leaving goes to its case: deciding only the change would not plan the closing of the sign-in.
 assert.ok(ws.includes('case "M24:STAFF_LEAVING":return proxyPost("/api/hr/proxy/leavings/"+id+"/decision"'));
});

// Round 3d: requester in the inbox, Ask for more, register of decisions, HR staff figures, paid out per closing.
const inboxJava=read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/ApprovalsInbox.java");
const hrApi=read("../../../../../services/hr-payroll-core/src/main/java/org/medicuria/hr/TimeService.java");
const hrPolicy=read("../../../lib/hr/proxy-policy.ts");
const cashier=read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/billing/CashierService.java");
test("the inbox names the requester and Ask for more is recorded on the item and told to the requester",()=>{
 assert.match(inboxJava,/m\.put\("requestedBy"/);
 assert.match(ws,/gov\("info-requests",\{\.\.\.t,question:v\.q\}\)/);
 assert.match(contract,/\/info-requests:/);
});
test("the register of decisions reads the viewer's own decisions; staff figures are an audited HR read; paid out comes from the shift",()=>{
 assert.match(inboxJava,/public Map<String,Object> decisions\(/);
 assert.match(ws,/governance\/decisions"\+q/);
 assert.match(hrApi,/db\.audit\(a,UUID\.randomUUID\(\),"STAFF_FIGURES"/);
 assert.ok(hrPolicy.includes('"staff-figures"'));
 assert.match(cashier,/AS \\"paidOutMinor\\"/);
 // Received, paid out and moved are the service's own sums: working them out from the count hid the cash taken to the bank (24 December 2026).
 for(const f of ["cashReceivedMinor","cashPaidOutMinor","cashMovedMinor"]){assert.ok(ws.includes("r."+f),f);assert.ok(cashier.includes(f),f);}
});

const gov=read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/DirectorGovernance.java");
const m37=read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java");
test("Ask for more tells the requester through M37's api as governance, never by adding a user permission",()=>{
 assert.doesNotMatch(gov,/add\("m37:create"\)/);
 assert.match(gov,/DecisionNotices\.send\(notices,a,"GOV"/);
 assert.match(readFileSync(new URL("../../../../../services/operations-core/src/main/java/org/medicuria/operations/DecisionNotices.java",import.meta.url),"utf8"),/messages\.sendToStaff\(by,module,/);
 assert.match(m37,/implements org\.medicuria\.operations\.api\.SystemMessages/);
 // The sending module is handed to the shared message(...) step, which records it as routingRef.
 assert.match(m37,/return message\(onBehalfOf,"module:"\+fromModule,commandId,/);
 assert.match(m37,/fields\.put\("routingRef",routing\)/);
});
test("the register of decisions adds HR decisions read through the HR api",()=>{
 assert.match(ws,/\/api\/hr\/proxy\/decisions\/mine/);
 assert.ok(hrPolicy.includes('"decisions/mine"'));
});

// 12-director partial items (2026-12-19): Needs attention lists stock, overdue actions and complaints; staff summary prints the HR figures;
// the register of decisions says when the HR part was not read; a department opens its own figures.
test("needs attention, staff summary, register HR note and department figures are wired",()=>{
 assert.match(ws,/useGovList\("actions",view==="followup"\|\|view==="home"/);
 assert.match(ws,/useGovList\("complaints",view==="quality"\|\|view==="home"/);
 assert.match(ws,/par-levels\?limit=200",mayAsk\("stockItems"\)&&\(view==="supplies"\|\|view==="home"/);
 assert.match(ws,/id:"attn-stock"/);assert.match(ws,/id:"attn-actions"/);assert.match(ws,/id:"attn-complaints"/);
 assert.ok(!ws.includes("are not listed: no service holds them"));
 assert.equal((ws.match(/onClick=\{staffSummary\}/g)??[]).length,2);
 assert.match(ws,/data-hr-unread/);
 assert.match(ws,/onOpen=\{n=>go\("departments",n\)\}/);
 assert.match(ws,/deptRows\(key\)/);
});

test("Change head, Assign and Close incident are saved through their owning services",()=>{
 assert.match(ws,/"\/api\/hr\/proxy\/departments\/"\+encodeURIComponent\(String\(openDep\.id\)\)\+"\/head"/);
 assert.match(ws,/"\/api\/incidents\/proxy\/"\+o\.incidentId\+"\/assign"/);
 assert.match(ws,/"\/api\/incidents\/proxy\/"\+o\.incidentId\+"\/close"/);
 assert.match(ws,/onClick=\{form_\("closeInc"\)\}/);
 assert.ok(!ws.includes("Heads of department are held by HR; they cannot be changed from here yet."));
 assert.ok(!ws.includes("Following up an incident has no service for the director yet."));
});

test("an answer without a figure is not called a failed read, and a sum carries the hospital's currency",()=>{
 // HR sends no number while no post is planned; billing and the ledger send an empty list before the first entry.
 assert.match(ws,/n===null\?"unplanned" as const:null/);assert.match(ws,/No posts planned yet/);assert.match(ws,/Aucun poste planifié pour l’instant/);
 assert.match(ws,/Array\.isArray\(read\)&&read\.length===0\?\{value:"—",tone:"off" as const,hint:tr\("Nothing recorded yet"/);
 // The debt is one total of the service, for every supplier; purchasing and finance are never added.
 assert.match(ws,/office\/supplier-debts",forMoney/);assert.match(ws,/perCurrency\(debtsRead\.purchasing,"owedMinor",L\)/);
 assert.match(ws,/wardList instanceof Map\?wardList\.get\(r\.dims\.ward\)/);
});
