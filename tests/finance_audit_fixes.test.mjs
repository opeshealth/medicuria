// Accounting and finance desk audit (source-level, like its neighbours): the cash pay-out slip prints once a refund is approved, the reports follow a
// chosen period with a table to print and export (by department, way of paying, cashier), every debtor can be listed, dead rows and columns are gone,
// every account has its balance, shift history has a period and the reason for a difference, the finance menu has Patient accounts under "Billing",
// reversal reasons are French too, every claim state is read, and the shift paper's "not in the drawer" part holds no cash.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const cx="apps/web/components/billing-and-cashier/cx/",java="services/operations-core/src/main/java/org/medicuria/operations/billing/";
const receipts=read(cx+"ReceiptsRefunds.tsx"),reports=read(cx+"Reports.tsx"),accounts=read(cx+"Accounts.tsx"),books=read(cx+"Books.tsx"),shift=read(cx+"MyShift.tsx"),
 insurance=read(cx+"Insurance.tsx"),prices=read(cx+"PriceListPage.tsx"),words=read(cx+"words.ts");
const cashier=read(java+"CashierService.java"),api=read(java+"BillingApi.java"),print=read(java+"BillingPrintService.java");
const contract=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json"));
const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
const french=s=>assert.ok(words.includes(JSON.stringify(s)+":"),"French for: "+s);

test("F3: the cash pay-out slip is offered as soon as the refund is approved, for a cash payment",()=>{
 assert.match(receipts,/state==="Refund approved"&&refund&&paidCash&&<Btn label=\{w\("Print cash pay-out slip"\)\}[^\n]*"print\/cash-authorizations\/"\+str\(refund\.refundId\)/);
 // The service makes it for an approved refund.
 assert.match(print,/List\.of\("APPROVED","SETTLED"\)\.contains\(r\.get\("status"\)\)/);
});

test("F4a: the totals read takes a period in the contract, bounded, and the handler passes it on",()=>{
 const get=contract.paths["/api/v1/operations/M19/billing/payments/totals"].get,names=get.parameters.map(p=>p.name);
 assert.deepEqual(names,["days","from","to"]);
 for(const n of ["from","to"])assert.equal(get.parameters.find(p=>p.name===n).schema.format,"date");
 assert.match(get.description,/at most 366 days/);
 const period=contract.components.schemas.PaymentTotals.properties.period;
 assert.deepEqual(period.properties.currencies.items.required,["currency","amountMinor","receipts","depositsMinor","depositReceipts","givenBackMinor","byTender","depositsByTender","byCategory","byCashier"]);
 assert.ok(!contract.components.schemas.PaymentTotals.required.includes("period"),"an answer without a period stays valid");
 assert.match(api,/@GetMapping\("\/payments\/totals"\)[^\n]*@RequestParam\(required=false\) String from,@RequestParam\(required=false\) String to[^\n]*cashier\.totals\(actor\(jwt\),days,from,to\)/);
 const m=cashier.slice(cashier.indexOf("public Map<String,Object> totals(OperationWorkflow.Actor a,int days,String from,String to){"));
 assert.ok(m.length>100);
 const body=m.slice(0,m.indexOf("private static Map<String,Object> amount("));
 assert.match(body,/a\.require\("m19:read"\)/);
 assert.match(body,/BillingException\.bad\("invalid_period"\)/);assert.match(body,/BillingException\.bad\("period_too_long"\)/);
 // Read only, inside the facility scope, with the rules of today's figures.
 assert.match(body,/core\.scoped\(a,/);assert.doesNotMatch(body,/INSERT|UPDATE|DELETE/);
 assert.match(body,/ARRIVED_PAYMENT/);assert.match(body,/ARRIVED_DEPOSIT/);assert.match(body,/p\.status='CONFIRMED'/);
 assert.match(body,/p\.cell_id=\? AND p\.facility_id=\?/);
});

test("F4a and F4b: by department, by way of paying and by cashier follow the page's period, each with a table that prints and exports",()=>{
 assert.match(reports,/useGet<unknown>\(fits\?"payments\/totals":null,\{from:range\?\.from,to:range\?\.to\}\)/);
 assert.match(reports,/got\.from===range\?\.from&&got\.to===range\?\.to/);
 for(const tab of ["ByWay","ByService","ByCashier"])assert.match(reports,new RegExp("<"+tab+" range=\\{money\\.range\\} words=\\{money\\.period\\}/>"));
 assert.equal((reports.match(/<SheetCard sheet=\{sheet\} period=\{words\}/g)??[]).length,3);
 assert.match(reports,/C:\["Today","By way of paying","By service","By cashier",/);assert.match(reports,/F:\["Today","By way of paying","By service","By cashier","Money owed",/);
 // The table card is the shared one: its Print goes through the one print engine and its Export is a CSV.
 const office=read("apps/web/components/office-reports/OfficeReports.tsx");
 assert.match(office,/printDocument\(\{\.\.\.docFromReport\(/);assert.match(office,/saveCsv\(/);
 assert.match(read("apps/web/components/office-reports/MoneyPeriod.tsx"),/return \{node,sheet,period:words,lang,range\};/);
 assert.match(read("apps/web/lib/billing-and-cashier/totals.ts"),/export function periodTotalsOf\(/);
 for(const s of ["By cashier","Revenue by department","Revenue by way of paying","Revenue by cashier","Way of paying","Payments on bills","Total received","Choose a period of 366 days at most.","Not available yet: the billing service does not add up a chosen period."])french(s);
});

test("F4c and F18: every debtor is listed with See all, and the finance home's Still owed opens it",()=>{
 assert.match(reports,/w\("See all"\)\+" \("\+owers\.length\+"\)"/);
 assert.match(reports,/\{all&&<SheetCard sheet=\{debtors\}/);
 assert.match(reports,/searchParams\.get\("view"\)!=="owed"/);assert.match(reports,/<Owed seeAll=\{owedAsked\}\/>/);
 const home=read("apps/web/components/dashboards/cashier/FinanceManagerHome.tsx");
 assert.match(home,/owedHref=reportsHref&&reportsHref\+\(reportsHref\.includes\("\?"\)\?"&":"\?"\)\+"view=owed"/);
 assert.match(home,/key:"owed"[^\n]*href:owedHref/);assert.match(home,/key:"received"[^\n]*href:billingHref\(statuses,"reports"\)/);
 french("See all");french("Everyone who owes");french("Show the largest only");
});

test("F4d to F4g: no permanent 'Top items', no dead Preview, the payer is picked, issued documents are searched",()=>{
 assert.doesNotMatch(reports,/Top items/);assert.doesNotMatch(reports,/NO_SERVICE/);
 assert.match(reports,/"DOC-M19-13":"trialbalance"/);assert.match(reports,/docAct\("trialbalance","Trial balance",\(\)=>"print\/ledger\/statements"/);
 for(const code of ["DOC-M19-10","DOC-M19-11","DOC-M19-12","DOC-M19-14"])assert.ok(reports.includes('"'+code+'":["'),"a page for "+code);
 assert.match(reports,/DOC_WHERE\[code\]\?<Btn label=\{w\("Printed on:"\)\+" "\+w\(DOC_WHERE\[code\]\[1\]\)\}[^\n]*flow\.go\(DOC_WHERE\[code\]\[0\]\)/);
 assert.match(reports,/payers\?\.length\?\{k:"payer",label:w\("Payer"\),type:"find",find:findPayer\}/);
 assert.equal((reports.match(/\[payerField\]/g)??[]).length,2);
 assert.match(reports,/type="search"[^\n]*value=\{docQ\}/);assert.match(reports,/found\.map\(\(r,k\)=>/);
 for(const s of ["Printed on:","Find an older document","Number, kind or patient"])french(s);
});

test("F5: every open account is read for its balance, and a part that did not answer is said",()=>{
 assert.match(accounts,/const debt=useEvery\("worklists\/patient-debt",\{kind:"ALL"\},"accountId",\[tick\]\);const debtPartial=debt\.data\?\.complete===false;/);
 assert.doesNotMatch(accounts,/patient-debt",\{kind:"ALL",limit:200\}/);
 assert.match(accounts,/\{debtPartial&&<Note tone="warn">/);
 french("Partial: not every balance could be read. The rows with a dash and the totals below are incomplete.");
});

test("F6: shift history has a period and shows the reason for a difference",()=>{
 assert.match(shift,/useGet<R\[\]>\(periodOn&&!periodBad\?"shifts":null,\{status:"CLOSED",from:pFrom,to:pTo\},\[tick\]\)/);
 assert.match(shift,/const why=\(s:R\)=>str\(s\.varianceReason\)\.trim\(\);/);
 assert.equal((shift.match(/w\("Reason for the difference"\)/g)??[]).length,3);
 // The read already takes the period (contract and service).
 const get=contract.paths["/api/v1/operations/M19/billing/shifts"].get;assert.deepEqual(get.parameters.map(p=>p.name),["status","from","to"]);
 assert.match(cashier,/variance_reason AS \\"varianceReason\\"/);
 french("Reason for the difference");french("Closed from");french("Show the last shifts");
});

test("F7: the finance manager's menu has Patient accounts, and the billing pages stand under Billing, not Insurance",()=>{
 const sections=nav.drawn["JOB-FINANCEMANAGER"].sections,of=name=>sections.find(s=>s.en===name),names=s=>s.items.map(i=>i.en);
 assert.deepEqual(sections.map(s=>s.en),["Finance","Billing","Insurance","Books"]);
 assert.equal(of("Billing").fr,"Facturation");
 assert.deepEqual(names(of("Billing")),["Patient accounts","Invoices","Receipts & refunds","My shift","Price list"]);
 assert.deepEqual(names(of("Insurance")),["Cover & permission","Claims","Insurers & rules"]);
 assert.deepEqual(of("Billing").items[0].ids,["M19-S01"]);
 // The job reads accounts.
 const rights=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
 assert.ok(JSON.stringify(rights).includes('"m19:read"'));
});

test("F9 and F14: reversal reasons are French too and sent in the page's language; Allocate to payer says when the job may not",()=>{
 for(const s of ["Entered by mistake","Service not done","Wrong patient"])french(s);
 assert.match(accounts,/charges\/"\+str\(r\.chargeId\)\+"\/reverse",\{body:\{reason:w\(o\.why\),expectedVersion:await v\(\)\}\}/);
 assert.match(accounts,/const alloc:Act=\{id:"alloc",label:w\("Allocate to payer"\),icon:<Split aria-hidden="true"\/>,disabled:flow\.can\("m19:payer"\)\|\|flow\.can\("m19:payer_share"\)\?undefined:w\("Your job does not allocate to payers\."\),/);
 assert.match(read(java+"BillingService.java"),/static void requireShare\(OperationWorkflow\.Actor a\)\{if\(!a\.permissions\(\)\.contains\("m19:payer_share"\)\)a\.require\("m19:payer"\);\}/);
});

test("F10: every claim is read in parts until the list ends; what could not be read is said (tests/finance_paging.test.mjs)",()=>{
 assert.match(insurance,/const claims=useClaims\(tick\);/);
 assert.match(insurance,/everyClaim\(part=>api<R\[\]>\("GET","claims",\{query:part\}\)\)/);
 assert.match(insurance,/claims\.cut&&<Note tone="warn">/);assert.match(insurance,/claims\.partial&&<Note tone="warn">/);
 french("Not every claim could be read: only the newest");french("Partial: not every claim could be read.");
});

test("F12 and F13: no call to a route that does not exist, no column that is always a dash",()=>{
 assert.doesNotMatch(books,/opening-balances/);assert.doesNotMatch(books,/ledger_opening_balance_approval/);
 // The opening balance itself is still posted through the ledger.
 assert.match(books,/id:"open_bal"/);assert.match(books,/journalCode:"OD"/);
 assert.doesNotMatch(prices,/coverWord/);assert.doesNotMatch(prices,/w\("Insurance"\)/);
 assert.match(prices,/head=\{\[w\("Code"\),w\("Item"\),w\("Unit"\),w\("Price"\),w\("State"\)\]\}/);
});

test("C3 follow-up: the shift paper's 'not in the drawer' part takes only ways of paying that are not cash",()=>{
 const part=print.slice(print.indexOf('s.put("nonCashByTender"'),print.indexOf('return store(c,a,"DOC-M19-03"'));
 assert.equal((part.match(/t\.code=[pd]\.tender_code AND t\.kind<>'CASH'/g)??[]).length,2);
 assert.match(part,/t\.cell_id=p\.cell_id AND t\.facility_id=p\.facility_id AND t\.code=p\.tender_code/);
 assert.match(part,/t\.cell_id=d\.cell_id AND t\.facility_id=d\.facility_id AND t\.code=d\.tender_code/);
});
