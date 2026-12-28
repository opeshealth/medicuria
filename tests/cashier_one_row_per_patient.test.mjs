// Launch test of 28 December 2026, cashier desk and finance home: the receipt names its cashier (C1) and holds no ledger entry (C2), a bill line is
// printed in the language of the paper (C3), a shift open since an earlier day is said (C4), the home has no "Quick actions" row (C5), a paper has one
// hospital name (C6), one row and one payment per patient (C8, NW11), "Still owed" names its part that is not invoiced (F1), one date form (SY9).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {billsByPatient, cashOverBills} from "../apps/web/lib/billing-and-cashier/patient-bills.ts";
import {debtOf, notInvoiced} from "../apps/web/lib/billing-and-cashier/debt.ts";
import {namesStaff} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const web = (p) => read("apps/web/" + p), ops = (p) => read("services/operations-core/src/main/java/org/medicuria/operations/" + p);
const id = (r) => r.invoiceId ?? r.accountId;

test("C8/NW11: one row per patient with everything owed; two currencies and bills without a patient are never put together", () => {
  const rows = [
    {invoiceId: "i1", patientRef: "p1", currency: "XAF", patientDueMinor: 600},
    {invoiceId: "i2", patientRef: "p2", currency: "XAF", patientDueMinor: 3000, emergency: true},
    {accountId: "a3", patientRef: "p1", currency: "XAF", patientDueMinor: 14500},
    {invoiceId: "i4", patientRef: "p1", currency: "EUR", patientDueMinor: 100},
    {invoiceId: "i5", currency: "XAF", patientDueMinor: 50}, {invoiceId: "i6", currency: "XAF", patientDueMinor: 70}];
  const groups = billsByPatient(rows, id);
  assert.deepEqual(groups.map(g => [g.key, g.bills.map(id), g.dueMinor, g.emergency]), [
    ["patient:p1:XAF", ["i1", "a3"], 15100, false], ["patient:p2:XAF", ["i2"], 3000, true], ["patient:p1:EUR", ["i4"], 100, false], ["i5", ["i5"], 50, false], ["i6", ["i6"], 70, false]]);
  assert.equal(groups[0].lead, rows[0]);
  // The row keeps its name when its first bill is paid: the patient stays selected for the rest.
  assert.equal(billsByPatient(rows.slice(2), id)[0].key, "patient:p1:XAF");
});

test("C8/NW11: the cash is shared over the bills in order; the change of the whole payment stands once, on the last receipt", () => {
  assert.deepEqual(cashOverBills([600, 14500], 20000), [{amountMinor: 600, receivedMinor: 600}, {amountMinor: 14500, receivedMinor: 19400}]);
  assert.deepEqual(cashOverBills([600, 14500], 15100), [{amountMinor: 600, receivedMinor: 600}, {amountMinor: 14500, receivedMinor: 14500}]);
  const shares = cashOverBills([3000, 600, 14500], 20000);
  assert.equal(shares.reduce((s, x) => s + x.receivedMinor - x.amountMinor, 0), 20000 - 18100, "the change adds up to the change of the whole payment");
  assert.ok(shares.every(x => x.receivedMinor >= x.amountMinor));
  for (const [dues, got] of [[[600, 14500], 15099], [[], 100], [[600, 0], 600], [[600.5], 700], [[600], Number.NaN]]) assert.equal(cashOverBills(dues, got), null);
});

test("C8/NW11: the desk lists patients and takes one payment for their bills through the service's route for several bills, with one receipt", () => {
  const desk = web("components/billing-and-cashier/cx/CashierDesk.tsx");
  assert.match(desk, /billsByPatient\(rows,rowOf\)/);
  assert.match(desk, /<List label=\{w\("Cashier desk"\)\} rows=\{groups\}/, "the list shows one row per patient");
  assert.match(desk, /function PatientBillsPanel\(/);
  assert.match(desk, /id:"payall",label:w\("Take payment"\),icon:<Banknote aria-hidden="true"\/>,kind:"p"/, "the button keeps its look: primary, with the banknote");
  const panel = desk.slice(desk.indexOf("function PatientBillsPanel("), desk.indexOf("function DeskPanel("));
  // Since V1860 the service records the whole payment in one transaction (tests/cashier_one_payment_several_bills.test.mjs): the desk no longer
  // sends one payment per bill, so a payment can no longer stop half way and "partly paid" has gone.
  assert.match(panel, /call<Row>\("POST","payments\/bills",\{body:\{invoiceIds:/);assert.match(panel, /paymentIntent\(/);
  assert.doesNotMatch(panel, /call<Row>\("POST","payments",|payments\/batch|payments\/manual|partly\(/);
  assert.match(panel, /Not enough cash/);
  assert.match(desk, /setToPrint\(/, "the receipt opens");
});

test("C1: the cashier's receipt print asks the staff register, with the names read every member of staff may use", () => {
  assert.equal(namesStaff("payments/7d0c5f0a-1111-4222-8333-444455556666/receipt/print"), true);
  assert.equal(namesStaff("print/daily-reports"), true);
  for (const p of ["print/templates", "print/templates/approve", "payments", "payments/7d0c5f0a-1111-4222-8333-444455556666/refunds"]) assert.equal(namesStaff(p), false, p);
  assert.match(web("app/api/billing-and-cashier/proxy/[...segments]/route.ts"), /if\(method==="POST"&&namesStaff\(path\)\)\{\s*try\{const hr=await serviceBearer\(.*?,"hr"\)/);
  const api = ops("billing/BillingApi.java"), route = api.slice(api.indexOf('@PostMapping("/payments/{id}/receipt/print")'), api.indexOf('@PostMapping("/payments/{id}/refunds")'));
  assert.match(route, /X-Medicuria-Hr-Token/);assert.match(route, /staff\.ask\(jwt\.getSubject\(\),hrToken\);\s*return print\.printReceipt\(/);
  const hr = ops("HrPendingDecisions.java");
  assert.match(hr, /read\("\/api\/v1\/hr\/staff-names",hrToken,MAX_DIRECTORY\)/);assert.doesNotMatch(hr, /read\("\/api\/v1\/hr\/staff-directory"/);
  // On screen the same read names the cashier of a receipt and of a shift.
  assert.match(web("components/billing-and-cashier/cx/data.tsx"), /export function useStaffName\(\)\{[\s\S]{0,400}readStaffNames\(\)/);
  assert.match(web("components/billing-and-cashier/cx/ReceiptsRefunds.tsx"), /Caissier · Cashier<\/span><b>\{staffName\(r\.issuedBy\)\|\|/);
  assert.match(web("components/billing-and-cashier/cx/MyShift.tsx"), /const who=\(s:R\)=>staffName\(s\.cashierId\)\|\|/);
});

test("C2, C3, C6: the patient's receipt has no ledger entry, its lines are in the language of the paper, and a paper has one hospital name", () => {
  const print = ops("billing/BillingPrintService.java");
  const p11 = print.slice(print.indexOf('case "P11"->{'), print.indexOf('case "DOC-M19-03"'));
  assert.ok(p11.length > 200 && p11.length < 6000, "the receipt's part was found");
  assert.doesNotMatch(p11, /journalLines|"journal"|"debit"|"credit"/);
  assert.match(p11, /kv\(h,l,"cashier",s\.get\("cashierRef"\)\);kv\(h,l,"shift",s\.get\("shiftRef"\)\);/);
  assert.match(p11, /kv\(h,l,"tender",tenderShown\(s\)\)/);
  const deposit = print.slice(print.indexOf('case "DOC-M19-10"->{'), print.indexOf('case "DOC-M19-11"'));
  assert.doesNotMatch(deposit, /"journal"/);
  // The snapshot still keeps the entry: the stored record of the copy is not thinner.
  assert.match(print, /s\.put\("journalLines",/);
  assert.match(print, /private List<Map<String,Object>> billLines\(/);
  assert.match(print, /CASE WHEN \?='fr' THEN cc\.description_fr ELSE cc\.description END/);
  assert.equal(print.match(/billLines\(a,/g).length, 3, "the invoice, the receipt and the receipt of several bills");
  const head = print.slice(print.indexOf("private PrintRender.Letterhead letterhead("), print.indexOf("private static String txt("));
  assert.match(head, /String alt="bi"\.equals\(locale\)&&b\.nameFr\(\)!=null&&!b\.nameFr\(\)\.equals\(name\)\?b\.nameFr\(\):null;/);
  assert.match(head, /name!=null\?name:tName/, "the template's issuer is the fallback only");
});

test("C4, C5: the cashier home has no Quick actions row, and a shift open since an earlier day is said with its two figures named", () => {
  const home = web("components/dashboards/cashier/CashierHome.tsx"), words = web("components/dashboards/cashier/finance-home.ts");
  assert.doesNotMatch(home, /id="quick"|styles\.quick|t\.quick\b/);
  assert.match(home, /shiftOld=!!myShift&&!!str\(myShift\.openedAt\)&&!isToday\(myShift\.openedAt,zone,today\)/);
  assert.match(home, /key:"shiftold"/);assert.match(home, /label:t\.receivedTodayAll/);assert.match(home, /t\.shiftOpenSince/);
  for (const k of ["receivedTodayAll", "shiftOpenSince", "shiftOld", "shiftOldSub"]) assert.equal(words.split(k + ":").length, 3, k + " in English and French");
  assert.match(words, /cashTaken:"Cash taken in this shift"/);assert.match(words, /cashTaken:"Espèces reçues pendant ce poste"/);
  const desk = web("components/billing-and-cashier/cx/CashierDesk.tsx");
  assert.match(desk, /shiftOld&&<Note tone="warn"/);assert.match(desk, /w\("Received today, all tills"\)/);
});

test("F1: what is owed but not on an issued invoice is named, so the home and the Invoices page are not two figures for one thing", () => {
  const data = {currency: "XAF", items: [
    {accountId: "a1", currency: "XAF", unbilledWipMinor: 3500, draftedMinor: 0, billedDueMinor: 0, outstandingDebtMinor: 3500},
    {accountId: "a2", currency: "XAF", unbilledWipMinor: 0, draftedMinor: 1000, billedDueMinor: 2000, outstandingDebtMinor: 3000},
    {accountId: "a3", currency: "XAF", unbilledWipMinor: 0, draftedMinor: 0, billedDueMinor: 0, outstandingDebtMinor: 0}]};
  assert.deepEqual(debtOf(data).owed, [{currency: "XAF", owedMinor: 6500}]);
  assert.deepEqual(notInvoiced(data), [{currency: "XAF", notInvoicedMinor: 4500}]);
  assert.deepEqual(notInvoiced({items: [{currency: "XAF", billedDueMinor: 2000, outstandingDebtMinor: 2000}]}), []);
  assert.deepEqual(notInvoiced(null), []);
  const home = web("components/dashboards/cashier/FinanceManagerHome.tsx");
  assert.match(home, /sub:loose\.length\?fill\(t\.byPatientsNotInvoiced,money\.sum\(loose,"notInvoicedMinor"\)\):t\.byPatients/);
  assert.equal(web("components/dashboards/cashier/finance-home.ts").split("byPatientsNotInvoiced:").length, 3);
});

test("SY9: the cashier pages write a date in the hospital's own form, not in a form of the browser", () => {
  const data = web("components/billing-and-cashier/cx/data.tsx"), fmt = data.slice(data.indexOf("export function useFmt()"), data.indexOf("return {money,bare,short,time,day,when};"));
  assert.match(fmt, /showTime\(s,\{part:"date"\}\)/);assert.match(fmt, /showTime\(s,\{part:"time"\}\)/);
  assert.doesNotMatch(fmt, /toLocaleDateString|toLocaleTimeString|month:"short"/);
});

test("every new word of the desk has its French", () => {
  const words = web("components/billing-and-cashier/cx/words.ts"), desk = web("components/billing-and-cashier/cx/CashierDesk.tsx");
  const panel = desk.slice(desk.indexOf("function PatientBillsPanel("), desk.indexOf("function DeskPanel("));
  const said = [...panel.matchAll(/\bw\("((?:[^"\\]|\\.)+)"\)/g)].map(m => m[1]);
  assert.ok(said.length > 8);
  for (const s of [...said, "Received today, all tills"]) assert.ok(words.includes(JSON.stringify(s) + ":"), "no French for: " + s);
});
