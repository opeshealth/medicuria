// One payment and one receipt over several bills (cashier, hand test of the live system, 28 December 2026). The patient with a consultation bill, a
// laboratory bill and a pharmacy bill was paid bill by bill: three payments, three receipts. Now the cashier ticks the bills, takes ONE amount in one
// way of paying, and the service records one payment per bill under one group in one transaction (V1860) and prints one receipt.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {amountOverBills} from "../apps/web/lib/billing-and-cashier/patient-bills.ts";
import {isAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";

// Sources are read with Unix line ends, whatever the checkout wrote.
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const web = (p) => read("apps/web/" + p), ops = (p) => read("services/operations-core/src/main/java/org/medicuria/operations/billing/" + p);
const between = (text, from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a + from.length); assert.ok(a >= 0 && b > a, "found: " + from); return text.slice(a, b); };

test("one amount fills the ticked bills in order; a part payment leaves the last bill it reaches partly paid and the rest untouched", () => {
  assert.deepEqual(amountOverBills([600, 14500, 3000], 18100), [600, 14500, 3000]);
  assert.deepEqual(amountOverBills([600, 14500, 3000], 10000), [600, 9400, 0]);
  assert.deepEqual(amountOverBills([600, 14500, 3000], 600), [600, 0, 0]);
  assert.deepEqual(amountOverBills([2200], 1), [1]);
  for (const [dues, amount] of [[[600, 14500], 15101], [[], 100], [[600, 0], 600], [[600.5], 600], [[600], 0], [[600], -1], [[600], Number.NaN]]) assert.equal(amountOverBills(dues, amount), null);
  for (const amount of [1, 599, 600, 601, 15099, 15100]) assert.equal(amountOverBills([600, 14500], amount).reduce((s, x) => s + x, 0), amount, "nothing is lost or added");
});

test("the service takes the whole payment in one transaction: one payment per bill under one group, each confirmed as a single payment is", () => {
  const cashier = ops("CashierService.java");
  const pay = between(cashier, "public Map<String,Object> payBills(Cmd c,Map<String,Object> raw){", "\n /** The most bills one payment may cover");
  assert.match(pay, /a\.require\("m19:cashier"\)/);
  assert.match(pay, /Body\.of\(raw,"invoiceIds","tenderCode","amountMinor","businessKey","externalRef","receivedMinor"\)/);
  // One scoped call writes everything: the group, every payment and its confirmation. No bill is paid outside it.
  const tx = between(pay, "UUID group=core.scoped(a,()->{", "\n  return core.scoped(a,()->paidBills(a,group));");
  assert.match(tx, /INSERT INTO medicuria_operations\.m19_payment_groups\(/);
  assert.match(tx, /INSERT INTO medicuria_operations\.m19_payments\([^)]*group_id\)/);
  assert.match(tx, /core\.event\(part,"PAYMENT",payment,"INITIATED"/);
  assert.match(tx, /confirm\(part,payment,null\);/, "the receipt row, the journal, the audit line and the outbox event of each bill are those of a single payment");
  assert.match(tx, /core\.event\(c,"PAYMENT_GROUP",id,"TAKEN"/);
  // The bills are locked in one fixed order before anything is read, and a repeat is answered before any check or write.
  assert.ok(tx.indexOf("for(UUID id:new TreeSet<>(invoices))bills.put(id,billing.lockInvoice(a,id));") < tx.indexOf("FROM medicuria_operations.m19_payment_groups WHERE cell_id=? AND facility_id=? AND business_key=?"));
  assert.ok(tx.indexOf("return (UUID)existing.get(\"group_id\");") < tx.indexOf("INSERT INTO medicuria_operations.m19_payment_groups("));
  assert.match(tx, /if\(!hash\.equals\(String\.valueOf\(existing\.get\("request_hash"\)\)\.trim\(\)\)\)throw BillingException\.conflict\("idempotency_collision"\);/);
  // Every refusal stands before the first write.
  const firstWrite = tx.indexOf("INSERT INTO medicuria_operations.m19_payment_groups(");
  for (const refusal of ["invoice_not_issued", "bills_in_several_currencies", "bills_of_several_patients", "tender_not_configured", "tender_taken_bill_by_bill", "invalid_receivedMinor", "invalid_externalRef", "amount_exceeds_balance", "core.transactionNumberFree(a,tender,ext);"]) {
    const at = tx.indexOf(refusal); assert.ok(at >= 0 && at < firstWrite, refusal + " is checked before anything is written");
  }
  // The amount fills the bills in the order sent, never more than a bill owes (payments still waiting for an operator count).
  assert.match(tx, /-billing\.pending\(a,id\);\s*long take=Math\.min\(Math\.max\(due,0\),left\);/);
  assert.match(tx, /if\(left>0\)throw BillingException\.conflict\("amount_exceeds_balance"\);/);
  // Cash: the change of the whole payment stands once, on the last bill.
  assert.match(tx, /Long\.valueOf\(n==paidBills\.size\(\)-1\?received-\(amount-take\):take\)/);
  // The single-bill path is as it was.
  assert.match(cashier, /public Map<String,Object> pay\(Cmd c,Map<String,Object> raw\)\{/);
  assert.match(cashier, /public Map<String,Object> payBatch\(Cmd c,Map<String,Object> raw\)\{/);
  assert.match(ops("BillingApi.java"), /@PostMapping\("\/payments\/bills"\) public Map<String,Object> payBills\([^)]*@RequestHeader\(value="Idempotency-Key",required=false\) String k,[^)]*\)\{return cashier\.payBills\(cmd\(jwt,k\),body\);\}/);
});

test("the database holds the same rules: a group is written once, its payments fit it, and it is whole when its transaction ends", () => {
  const sql = read("services/operations-core/db/migration/V1860__m19_one_payment_over_several_bills.sql");
  assert.match(sql, /CREATE TABLE medicuria_operations\.m19_payment_groups\(/);
  assert.match(sql, /UNIQUE\(cell_id,facility_id,business_key\)/);
  assert.match(sql, /bill_count integer NOT NULL CHECK\(bill_count BETWEEN 1 AND 20\)/);
  assert.match(ops("CashierService.java"), /static final int MAX_BILLS=20;/);
  assert.match(sql, /CREATE TRIGGER m19_payment_groups_append_only BEFORE UPDATE OR DELETE ON medicuria_operations\.m19_payment_groups/);
  assert.match(sql, /ALTER TABLE medicuria_operations\.m19_payments ADD COLUMN group_id uuid;/);
  assert.match(sql, /taken\+NEW\.amount_minor>g\.amount_minor/);
  assert.match(sql, /RAISE EXCEPTION 'm19_payment_group_other_patient'/);
  assert.match(sql, /CREATE CONSTRAINT TRIGGER m19_payment_group_whole AFTER INSERT ON medicuria_operations\.m19_payment_groups\s+DEFERRABLE INITIALLY DEFERRED/);
  assert.match(sql, /taken<>NEW\.amount_minor OR members<>NEW\.bill_count OR open_ones<>0/);
  // Row-level security, forced. The runtime role reads and adds; UPDATE is granted only so the payment trigger can lock the group row (FOR UPDATE), and the append-only trigger refuses every change. Never DELETE.
  assert.match(sql, /ALTER TABLE medicuria_operations\.m19_payment_groups FORCE ROW LEVEL SECURITY;/);
  assert.match(sql, /GRANT SELECT,INSERT,UPDATE ON medicuria_operations\.m19_payment_groups TO medicuria_operations_runtime;/);
  assert.doesNotMatch(sql, /GRANT[^;]*DELETE[^;]*m19_payment_groups/);
  assert.match(sql, /CREATE TRIGGER m19_payment_groups_append_only BEFORE UPDATE OR DELETE ON medicuria_operations\.m19_payment_groups\s+FOR EACH ROW EXECUTE FUNCTION medicuria_operations\.m19_forbid_mutation\(\);/);
  // One transaction number pays the group; outside the group the rule of V1320 stands.
  const guard = between(sql, "CREATE FUNCTION medicuria_operations.m19_payment_transaction_number_guard()", "DROP TRIGGER m19_payment_transaction_number");
  assert.match(guard, /p\.group_id=NEW\.group_id/);
  assert.match(guard, /IF medicuria_operations\.m19_transaction_number_used\(NEW\.cell_id,NEW\.facility_id,NEW\.tender_code,NEW\.external_ref\) THEN\s+RAISE EXCEPTION 'm19_external_ref_reused'/);
  const undo = read("services/operations-core/db/undo/U1860__m19_one_payment_over_several_bills.sql");
  assert.match(undo, /IF EXISTS\(SELECT 1 FROM medicuria_operations\.m19_payment_groups\) THEN RAISE EXCEPTION/, "the undo stops when a payment over several bills was taken");
  assert.match(undo, /EXECUTE FUNCTION medicuria_operations\.m19_transaction_number_guard\(\);/);
  assert.match(undo, /DROP TABLE medicuria_operations\.m19_payment_groups;/);
});

test("one receipt: the print of any payment of a group is the receipt of the group, with every bill, the total, the money given, the change and what is left", () => {
  const print = ops("BillingPrintService.java");
  const receipt = between(print, "public Map<String,Object> printReceipt(Cmd c,UUID paymentId,String loc){", "private Map<String,Object> groupReceipt(");
  assert.match(receipt, /if\(p\.get\("group_id"\)!=null\)\{Map<String,Object> whole=groupReceipt\(c,a,\(UUID\)p\.get\("group_id"\),locale\);if\(whole!=null\)return whole;\}/);
  const group = between(print, "private Map<String,Object> groupReceipt(", "// ------------------------------------------------------------------ DOC-M19-07");
  assert.match(group, /if\(parts\.size\(\)<2\)return null;/, "a group of one bill prints the ordinary receipt");
  assert.match(group, /ORDER BY r\.receipt_number FOR UPDATE OF p/);
  for (const key of ["receiptNumber", "amountMinor", "receivedMinor", "changeMinor", "balanceAfterMinor", "bills", "patientRef", "cashierRef", "paymentGroupId"]) assert.ok(group.includes(`s.put("${key}",`), key);
  // The same paper code and the same store as every receipt: one print engine, one register of copies, counted on the first payment of the group.
  assert.match(group, /return store\(c,a,"P11","PAYMENT",leadPayment,locale,t,s,null,null,dg,cur\);/);
  const p11 = between(print, 'case "P11"->{', 'case "DOC-M19-19"');
  assert.match(p11, /for\(Map<String,Object> bill:rows\(s\.get\("bills"\)\)\)\{/);
  assert.match(p11, /rows\(bill\.get\("billLines"\)\)/);
  assert.match(p11, /kv\(h,l,"receiptNo",numbered\("RC",bill\.get\("receiptNumber"\)\)\);kv\(h,l,"amount",money\(bill\.get\("amountMinor"\),dg,cur\)\);kv\(h,l,"balanceAfter",money\(bill\.get\("balanceAfterMinor"\),dg,cur\)\);/);
  assert.doesNotMatch(group + p11, /"journal"|"debit"|"credit"/, "the patient's paper holds no ledger entry");
  // No new paper style anywhere: the web opens the service's own receipt in the one preview.
  const desk = web("components/billing-and-cashier/cx/CashierDesk.tsx");
  assert.match(desk, /receipt\.print\("payments\/"\+next\+"\/receipt\/print",w\("Payment receipt"\)\)/);
});

test("the desk: bills ticked by default, one amount and one way to pay, one call, one receipt; gateway tenders stay bill by bill", () => {
  const desk = web("components/billing-and-cashier/cx/CashierDesk.tsx");
  const panel = between(desk, "function PatientBillsPanel(", "export const WAITING_FOR_OPERATOR");
  assert.match(panel, /fields:\[\.\.\.g\.bills\.map\(\(r,i\)=>\(\{k:"b"\+i,[^}]*type:"check" as const,def:"1",optional:true\}\)\),/, "every bill is a tick, ticked when the form opens");
  assert.match(panel, /const ways=tenders\.active\.filter\(x=>!x\.requiresGateway\);/);
  assert.match(panel, /\{k:"how",label:w\("Way to pay"\),type:"select"/);
  assert.match(panel, /\{k:"amt",label:w\("Amount \(part payment allowed\)"\),type:"money",def:text\(total\)\}/);
  assert.match(panel, /if\(!ticked\.length\)return w\("Tick at least one bill\."\);/);
  assert.match(panel, /amt>owed\)return w\("The amount cannot be more than"\)/);
  assert.match(panel, /amountOverBills\(ticked\.map\(r=>numv\(r\.patientDueMinor\)\),amt\)/);
  assert.match(panel, /for\(const r of ticked\.filter\(\(_,i\)=>shares\[i\]>0\)\)/, "a bill the amount does not reach is not named and gets no invoice now");
  assert.equal([...panel.matchAll(/call<Row>\("POST","payments[^"]*"/g)].length, 1, "one call takes the money");
  assert.match(panel, /call<Row>\("POST","payments\/bills",\{body:\{invoiceIds:ids,tenderCode:v\.how,amountMinor:amt,businessKey:once\.key,externalRef:isCash\?undefined:\(v\.ref\?\?""\)\.trim\(\),receivedMinor:isCash\?got:undefined\}\}\)/);
  assert.match(panel, /const once=paymentIntent\(\{bill:\[\.\.\.ids\]\.sort\(\)\.join\("\+"\),ways:\[v\.how\],amountMinor:amt\}\);/, "one key for the intention, kept until the service answers");
  assert.match(panel, /done\([^;]*\[str\(res\.data\.primaryPaymentId\)\]\);return "keep";/, "one receipt opens");
  // The browser may reach the new route, and only as a write.
  assert.equal(isAllowed("POST", "payments/bills"), true);
  assert.equal(isAllowed("GET", "payments/bills"), false);
  // Every word of the panel and every new refusal has its French.
  const words = web("components/billing-and-cashier/cx/words.ts");
  for (const s of ["These bills are not all of one patient. Nothing was taken.", "These bills are in more than one currency. Nothing was taken.", "This way to pay is confirmed by the operator: open each bill to take it.", "Take payment for the ticked bills", "Total of the ticked bills", "one receipt"])
    assert.ok(words.includes(JSON.stringify(s) + ":"), "no French for: " + s);
  for (const code of ["bills_of_several_patients", "bills_in_several_currencies", "tender_taken_bill_by_bill"]) assert.ok(desk.includes(code + ":\""), code);
});

test("the contract names the route, its fields and its refusals", () => {
  const api = JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json"));
  const op = api.paths["/api/v1/operations/M19/billing/payments/bills"].post;
  assert.equal(op["x-required-permission"], "m19:cashier");
  assert.equal(op["x-java-service-method"], "cashier.payBills");
  assert.deepEqual(Object.keys(op.requestBody.content["application/json"].schema.properties).sort(), ["amountMinor", "businessKey", "externalRef", "invoiceIds", "receivedMinor", "tenderCode"]);
  assert.equal(op.requestBody.content["application/json"].schema.additionalProperties, false);
  assert.ok(op.parameters.some(p => p.name === "Idempotency-Key" && p.required));
  for (const word of ["one transaction", "idempotency_collision", "bills_of_several_patients", "tender_taken_bill_by_bill", "primaryPaymentId", "Refunds and cancellations stay per payment"]) assert.ok(op.description.includes(word), word);
});
