package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Vendor bills and operating expenses on real PostgreSQL (restricted runtime role, FORCE RLS; V506). Synthetic fixtures only, created by the test
 * through maker-checker. Runs when MEDICURIA_OPS_PG_TEST=1 (as the other M19 database tests).
 */
final class ExpensePgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}

 private final class Office {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ExpenseService expenses=new ExpenseService(f.core);
  final OperationWorkflow.Actor clerk=f.actor("m19:post","m19:read"),approver=f.actor("m19:refund_approve","m19:read"),
   cashier=f.actor("m19:cashier","m19:read"),reader=f.actor("m19:read");
  Office(){
   f.cfg("ledger-accounts",f.m("code","A_EXP","name","Test supplies","accountType","EXPENSE","normalSide","DEBIT"));
   // V512: approval accrues the bill to SUPPLIER_PAYABLE (setting expense_accrual_on_approval, default on), so that account is configured too.
   f.cfg("ledger-accounts",f.m("code","A_AP","name","Test supplier payable","accountType","LIABILITY","normalSide","CREDIT"));
   f.cfg("system-accounts",f.m("role","SUPPLIER_PAYABLE","accountCode","A_AP"));
  }
  Map<String,Object> body(String billNo){
   return f.m("vendorName","Test Vendor","billNumber",billNo,"categoryCode","A_EXP","billDate","2026-04-01T08:00:00Z","dueDate","2026-05-01T17:00:00Z",
    "description","Test consumables","netMinor",1000,"taxMinor",193,"currency","XTS");
  }
  UUID record(String billNo){
   return UUID.fromString(String.valueOf(((Map<?,?>)expenses.record(f.c(clerk),body(billNo)).get("expense")).get("expenseId")));
  }
  long journalSum(String account,String side){
   return f.core.scoped(reader,()->f.core.jdbc.queryForObject("SELECT COALESCE(sum("+side+"_minor),0) FROM medicuria_operations.m19_journal_lines WHERE cell_id=? AND facility_id=? AND account_code=?",
    Long.class,f.cell,f.fac,account));
  }
 }

 @Test void aBillIsRecordedApprovedByAnotherPersonAndPaidWithABalancedJournal(){
  ready();var o=new Office();var f=o.f;
  UUID id=o.record("INV-1");
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)o.expenses.list(o.reader,"DRAFT",200).get("items");
  assertEquals(1,items.size());assertEquals("INV-1",items.getFirst().get("billNumber"));assertEquals(1193L,((Number)items.getFirst().get("totalMinor")).longValue());
  assertEquals("XTS",o.expenses.list(o.reader,null,200).get("currency"));
  var approved=(Map<?,?>)o.expenses.approve(f.c(o.approver),id,f.m("expectedVersion",1)).get("expense");
  assertEquals("APPROVED",approved.get("status"));
  var paid=(Map<?,?>)o.expenses.pay(f.c(o.cashier),id,f.m("tenderCode","BANK","paymentRef","VIR-TEST")).get("expense");
  assertEquals("PAID",paid.get("status"));assertEquals("BANK",paid.get("paidTenderCode"));assertEquals(o.cashier.actor().toString(),String.valueOf(paid.get("paidBy")));
  assertEquals(1193L,o.journalSum("A_EXP","debit"));assertEquals(1193L,o.journalSum("A_BANK","credit"));
  f.balancedLedger();
  assertEquals(1,((List<?>)o.expenses.list(o.reader,"PAID",200).get("items")).size());
 }

 @Test void aBillPaidInCashLeavesThePayersOwnDrawer(){
  ready();var o=new Office();var f=o.f;
  UUID id=o.record("INV-C1");o.expenses.approve(f.c(o.approver),id,f.m());
  code("open_shift_required",()->o.expenses.pay(f.c(o.cashier),id,f.m("tenderCode","CASH","paymentRef","PC-1")));
  UUID shift=f.openShift(o.cashier,1000);
  code("cash_exceeds_drawer",()->o.expenses.pay(f.c(o.cashier),id,f.m("tenderCode","CASH","paymentRef","PC-1")));
  f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",1000));
  UUID next=f.openShift(o.cashier,2000);
  var paid=(Map<?,?>)o.expenses.pay(f.c(o.cashier),id,f.m("tenderCode","CASH","paymentRef","PC-1")).get("expense");
  assertEquals("PAID",paid.get("status"));assertEquals(next.toString(),String.valueOf(paid.get("shiftId")));
  assertEquals(0L,((Number)f.cashier.closeShift(f.c(f.supervisor),next,f.m("countedCashMinor",807)).get("varianceMinor")).longValue(),"2000 less 1193 paid out");
  f.balancedLedger();
 }

 @Test void theRecorderNeverApprovesTheirOwnBill(){
  ready();var o=new Office();var f=o.f;
  var both=f.actor("m19:post","m19:refund_approve","m19:read");
  UUID id=UUID.fromString(String.valueOf(((Map<?,?>)o.expenses.record(f.c(both),o.body("INV-2")).get("expense")).get("expenseId")));
  code("self_approval_refused",()->o.expenses.approve(f.c(both),id,f.m()));
  code("stale_version",()->o.expenses.approve(f.c(o.approver),id,f.m("expectedVersion",7)));
 }

 @Test void aBillIsNeverPaidBeforeApprovalAndNeedsAnExpenseAccount(){
  ready();var o=new Office();var f=o.f;
  UUID id=o.record("INV-3");
  code("not_approved",()->o.expenses.pay(f.c(o.cashier),id,f.m("tenderCode","BANK","paymentRef","VIR-TEST")));
  var wrong=o.body("INV-4");wrong.put("categoryCode","A_BANK");
  code("not_an_expense_account",()->o.expenses.record(f.c(o.clerk),wrong));
  code("duplicate_vendor_bill",()->o.record("INV-3"));
  assertEquals(0L,o.journalSum("A_EXP","debit"));
 }

 @Test void permissionsAreChecked(){
  ready();var o=new Office();var f=o.f;
  code("capability_denied",()->o.expenses.record(f.c(o.reader),o.body("INV-5")));
  UUID id=o.record("INV-5");
  code("capability_denied",()->o.expenses.approve(f.c(o.cashier),id,f.m()));
  o.expenses.approve(f.c(o.approver),id,f.m());
  code("capability_denied",()->o.expenses.pay(f.c(o.approver),id,f.m("tenderCode","BANK","paymentRef","VIR-TEST")));
 }

 @Test void aRetryWithTheSameKeyRecordsOneBill(){
  ready();var o=new Office();var f=o.f;
  var cmd=f.c(o.clerk);
  var first=o.expenses.record(cmd,o.body("INV-6"));
  assertEquals(first,o.expenses.record(cmd,o.body("INV-6")));
  assertEquals(1,((List<?>)o.expenses.list(o.reader,null,200).get("items")).size());
  code("idempotency_collision",()->o.expenses.record(cmd,o.body("INV-7")));
 }

 @Test void eachHospitalSeesOnlyItsOwnBills(){
  ready();var a=new Office();var b=new Office();
  UUID id=a.record("INV-8");
  code("not_found",()->b.expenses.detail(b.reader,id));
  code("not_found",()->b.expenses.approve(b.f.c(b.approver),id,b.f.m()));
  assertEquals(0,((List<?>)b.expenses.list(b.reader,null,200).get("items")).size());
 }

 /** The VAT rule without a database: the service works the tax out, the setting decides whether a bill may carry its own. */
 @Test void theServiceWorksOutTheVat(){
  assertEquals(new ExpenseService.Vat("STANDARD",1925,193),ExpenseService.vat("STANDARD",null,null,1000,1925,false));
  assertEquals(new ExpenseService.Vat("EXEMPT",null,0),ExpenseService.vat("EXEMPT",0L,null,1000,1925,false));
  assertEquals(new ExpenseService.Vat("CUSTOM",null,50),ExpenseService.vat("CUSTOM",50L,null,1000,1925,true));
  assertEquals(new ExpenseService.Vat("CUSTOM",1000,100),ExpenseService.vat("CUSTOM",null,1000,1000,1925,true));
  assertEquals("STANDARD",ExpenseService.vat(null,193L,null,1000,1925,false).mode());
  code("custom_vat_not_allowed",()->ExpenseService.vat("CUSTOM",50L,null,1000,1925,false));
  code("custom_vat_not_allowed",()->ExpenseService.vat(null,50L,null,1000,1925,false));
  code("invalid_taxMinor",()->ExpenseService.vat("STANDARD",50L,null,1000,1925,true));
 }

 @Test void theVatRuleIsStampedOnTheBillAndCheckedByTheDatabase(){
  ready();var o=new Office();var f=o.f;
  UUID id=o.record("INV-9");
  var bill=o.expenses.detail(o.reader,id);
  assertEquals("STANDARD",bill.get("vatMode"));assertEquals(1925,((Number)bill.get("vatRateBp")).intValue());
  assertEquals(false,bill.get("canApprove"));assertEquals(true,o.expenses.detail(o.approver,id).get("canApprove"));
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("INSERT INTO medicuria_operations.m19_expenses(cell_id,facility_id,expense_id,voucher_number,vendor_name,category_code,description,net_minor,tax_minor,vat_mode,vat_rate_bp,custom_vat_allowed,currency,created_by) "+
   "VALUES(?,?,?,999,'Test Vendor','A_EXP','Wrong tax',1000,50,'STANDARD',1925,true,'XTS',?)",f.cell,f.fac,UUID.randomUUID(),UUID.randomUUID()));
 }
}
