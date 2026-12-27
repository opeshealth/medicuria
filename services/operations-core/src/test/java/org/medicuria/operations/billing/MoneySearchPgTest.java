package org.medicuria.operations.billing;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Searching and paging the cashier's and finance's lists on the server, so an older line is found and never cut. Real PostgreSQL, synthetic fixtures. */
final class MoneySearchPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static List<Object> ids(List<Map<String,Object>> rows,String key){return rows.stream().map(r->(Object)String.valueOf(r.get(key))).toList();}
 private static void name(BillingPgTest.Fx f,BillingPgTest host,UUID account,String name){
  host.admin().update("INSERT INTO medicuria_operations.m19_patient_labels(cell_id,facility_id,patient_ref,display_name) SELECT cell_id,facility_id,patient_ref,? FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",
   name,f.cell,f.fac,account);
 }

 @Test void paymentsAreFoundByReceiptReferenceAndPatientInEveryState(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);
  UUID one=f.issuedInvoice(),two=f.issuedInvoice();
  var paid=f.pay(f.cashierA,one,"CASH",1000,"ms-1","receivedMinor",1000);
  var sent=f.pay(f.cashierA,two,"BANK",500,"ms-2","externalRef","TRX-77_A");
  name(f,host,UUID.fromString(String.valueOf(f.invoice(two).get("accountId"))),"Test Élodie");
  assertEquals(List.of(String.valueOf(sent.get("paymentId"))),ids(f.cashier.payments(f.cashierA,null,null,false,"trx-77_",0,200),"paymentId"));
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),UUID.fromString(String.valueOf(paid.get("paymentId"))),f.m("amountMinor",300,"reason","Test")),"refundId");
  assertEquals(0L,((Number)f.cashier.payments(f.cashierA,one,null).getFirst().get("refundedMinor")).longValue(),"asked for, not given back yet");
  f.cashier.decideRefund(f.c(f.actor("m19:refund_approve")),refund,f.m("decision","APPROVE"));f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","T"));
  assertEquals(300L,((Number)f.cashier.payments(f.cashierA,one,null).getFirst().get("refundedMinor")).longValue());
  assertEquals(0,f.cashier.payments(f.cashierA,null,null,false,"trx-77%",0,200).size(),"a sign is searched as written");
  assertEquals(1,f.cashier.payments(f.cashierA,null,null,false,"élodie",0,200).size());
  assertEquals(List.of(String.valueOf(paid.get("paymentId"))),ids(f.cashier.payments(f.cashierA,null,null,false,String.valueOf(paid.get("receiptNumber")),0,200),"paymentId"));
  // A payment never changes, so two of the same moment are made here past its guard, for this one statement.
  host.admin().execute("DO $$ BEGIN SET LOCAL session_replication_role=replica; UPDATE medicuria_operations.m19_payments SET created_at=(SELECT max(created_at) FROM medicuria_operations.m19_payments WHERE facility_id='"+f.fac+"') WHERE facility_id='"+f.fac+"'; END $$");
  Set<Object> pages=new HashSet<>(ids(f.cashier.payments(f.cashierA,null,null,false,null,0,1),"paymentId"));pages.addAll(ids(f.cashier.payments(f.cashierA,null,null,false," ",1,1),"paymentId"));
  assertEquals(2,pages.size(),"two payments of one moment never fall on the same page twice");
  assertEquals("invalid_search",assertThrows(BillingException.class,()->f.cashier.payments(f.cashierA,null,null,false,"x".repeat(81),0,200)).getMessage());
  assertEquals("invalid_limit",assertThrows(BillingException.class,()->f.cashier.payments(f.cashierA,null,null,false,null,-1,200)).getMessage());
 }

 @Test void billsAreFoundByPatientAndTheSearchIsRecorded(){
  ready();var f=host.new Fx(false).configured();
  UUID one=f.issuedInvoice(),two=f.issuedInvoice();UUID account=UUID.fromString(String.valueOf(f.invoice(one).get("accountId")));name(f,host,account,"Test Amina");
  assertEquals(List.of(one.toString()),ids(f.billing.invoices(f.clerk,null,"amina",0,50),"invoiceId"));
  assertEquals(List.of(two.toString()),ids(f.billing.invoices(f.clerk,null,String.valueOf(f.invoice(two).get("invoiceNumber")),0,50),"invoiceId"));
  assertEquals(List.of(account.toString()),ids(f.billing.accounts(f.clerk,null,"AMINA",0,50),"accountId"));
  assertEquals(List.of(account.toString()),ids(f.billing.accounts(f.clerk,null,String.valueOf(f.invoice(one).get("invoiceNumber")),0,50),"accountId"));
  assertEquals(1,f.billing.invoices(f.clerk,null,null,1,50).size());assertEquals(1,f.billing.accounts(f.clerk,null,null,1,50).size());
  assertEquals(4L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE facility_id=? AND entity_type='PATIENT_LABELS' AND action='DISCLOSED'",Long.class,f.fac),
   "a search answers whose bill it is, so it leaves a line");
 }

 @Test void chargesNotYetInvoicedAreFoundByPatientBeyondTheFirstPage(){
  ready();var f=host.new Fx(false).configured();var capture=new ChargeCaptureService(f.core,f.billing);
  UUID one=f.account(),two=f.account();f.postedCharge(one,"CC1",1);f.postedCharge(two,"CC1",1);name(f,host,one,"Test Amina");
  assertEquals(1,items(capture.uninvoiced(f.clerk,null,0,1)).size());assertEquals(2L,((Number)capture.uninvoiced(f.clerk,null,0,1).get("total")).longValue());
  var found=capture.uninvoiced(f.clerk,"AMINA",0,50);assertEquals(1L,((Number)found.get("total")).longValue());assertEquals("Test Amina",items(found).getFirst().get("patientName"));
  assertEquals(0,items(capture.uninvoiced(f.clerk,"nobody",0,50)).size());
 }

 @Test void theOldestOpenSupplierBillIsReachedAndClearedEntriesAreMarked(){
  ready();var f=host.new Fx(false).configured();var clerk=f.actor("m19:post","m19:read");var chief=f.actor("m19:refund_approve","m19:read");var expenses=new ExpenseService(f.core);
  f.cfg("ledger-accounts",f.m("code","A_EXP","name","Test supplies","accountType","EXPENSE","normalSide","DEBIT"));
  f.cfg("ledger-accounts",f.m("code","A_AP","name","Test supplier payable","accountType","LIABILITY","normalSide","CREDIT"));
  f.cfg("system-accounts",f.m("role","SUPPLIER_PAYABLE","accountCode","A_AP"));
  List<UUID> bills=new ArrayList<>();
  for(int i=0;i<3;i++)bills.add(UUID.fromString(String.valueOf(((Map<?,?>)expenses.record(f.c(clerk),f.m("vendorName","Test Vendor","billNumber","MS-"+i,"categoryCode","A_EXP","dueDate","2026-05-01T17:00:00Z",
   "description","Test","netMinor",1000,"taxMinor",0,"currency","XTS")).get("expense")).get("expenseId"))));
  expenses.approve(f.c(chief),bills.get(0),f.m());expenses.refuse(f.c(chief),bills.get(2),f.m("reason","Test"));
  assertEquals(List.of(bills.get(1).toString(),bills.get(0).toString()),ids(items(expenses.list(chief,"DRAFT,APPROVED",0,200)),"expenseId"));
  assertEquals(List.of(bills.get(0).toString()),ids(items(expenses.list(chief,"DRAFT,APPROVED",1,1)),"expenseId"));
  assertEquals("invalid_status",assertThrows(BillingException.class,()->expenses.list(chief,"DRAFT,OPEN",0,200)).getMessage());

  f.openShift(f.cashierA,0);expenses.pay(f.c(f.cashierA),bills.get(0),f.m("tenderCode","BANK","paymentRef","T"));
  var before=f.billing.journals(chief,null,null,null,"A_BANK");assertEquals(1,before.size());assertEquals(false,before.getFirst().get("cleared"));
  var finance=f.actor("m19:reconcile","m19:post","m19:read");var reports=new LedgerReportService(f.core);
  var open=reports.createReconciliation(f.c(finance),f.m("accountCode","A_BANK"));
  UUID rec=UUID.fromString(String.valueOf(((Map<?,?>)open.getOrDefault("reconciliation",open)).get("reconciliationId")));
  reports.closeReconciliation(f.c(finance),rec,f.m("statementEndingMinor",0,"note","Test: bill paid before the first deposit","clearedEntryIds",List.of(before.getFirst().get("entryId").toString())));
  assertEquals(true,f.billing.journals(chief,null,null,null,"A_BANK").getFirst().get("cleared"));
  assertNull(f.billing.journals(chief,null,null,null,null).getFirst().get("cleared"),"cleared is said of one account");
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> items(Map<String,Object> answer){return (List<Map<String,Object>>)answer.get("items");}
}
