package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The money review of round 7 on real PostgreSQL (V1970): a deposit taken off a bill, the day of an entry written by hand, cash that is not in the
 * drawer, money of a payment not confirmed yet, and an insurer's payment recorded at the insurance desk. Synthetic fixtures of
 * {@link BillingPgTest.Fx} only. Runs when MEDICURIA_OPS_PG_TEST=1 (as the other M19 database tests).
 */
final class MoneySafetyPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}
 private static long n(Object o){return ((Number)o).longValue();}

 private final class Desk {
  final BillingPgTest.Fx f;final FolioService folios;final DepositService deposits;final LedgerReportService ledger;
  Desk(boolean gateway){
   f=host.new Fx(gateway).configured();deposits=new DepositService(f.core,f.billing);ledger=new LedgerReportService(f.core);
   folios=new FolioService(f.core,f.billing,new ChargeCaptureService(f.core,f.billing),(c,x)->Optional.of(ZoneOffset.UTC),()->Instant.now().minus(Duration.ofDays(30)),Clock.systemUTC());
   f.cfg("ledger-accounts",f.m("code","A_DEP","name","Test deposits","accountType","LIABILITY","normalSide","CREDIT"));
   f.cfg("system-accounts",f.m("role","PATIENT_DEPOSITS","accountCode","A_DEP"));
  }
  UUID deposit(UUID acct,long amount){
   @SuppressWarnings("unchecked") Map<String,Object> d=(Map<String,Object>)folios.collectDeposit(f.c(f.cashierA),acct,f.m("amountMinor",amount,"tenderCode","CASH")).get("deposit");
   return UUID.fromString(d.get("depositId").toString());
  }
  UUID bill(UUID acct){f.postedCharge(acct,"CC1",2);UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv,f.m());return inv;}
  UUID use(UUID dep,UUID inv,long amount){deposits.apply(f.c(f.cashierA),dep,f.m("invoiceId",inv.toString(),"amountMinor",amount));return (UUID)deposits.uses(f.cashierA,dep).getFirst().get("applicationId");}
  long net(String account){return host.admin().queryForObject("SELECT COALESCE(sum(debit_minor-credit_minor),0) FROM medicuria_operations.m19_journal_lines WHERE cell_id=? AND facility_id=? AND account_code=?",Long.class,f.cell,f.fac,account);}
  long applied(UUID dep){return host.admin().queryForObject("SELECT applied_minor FROM medicuria_operations.m19_folio_deposits WHERE cell_id=? AND facility_id=? AND deposit_id=?",Long.class,f.cell,f.fac,dep);}
  List<?> cancelledHolding(){return (List<?>)((Map<?,?>)ledger.checks(f.cashierA).get("depositsOnCancelledBills")).get("items");}
 }

 @Test void aBillPaidFromADepositIsCancelledOnlyAfterTheDepositIsTakenOffIt(){
  ready();var d=new Desk(false);var f=d.f;UUID acct=f.account(),inv=d.bill(acct);f.openShift(f.cashierA,0);
  UUID dep=d.deposit(acct,3000),use=d.use(dep,inv,1000);
  code("invoice_has_used_deposit",()->f.billing.cancelInvoice(f.c(f.issuer),inv,f.m("reason","Test")));
  code("capability_denied",()->d.deposits.release(f.c(f.supervisor),use,f.m("reason","Wrong bill")));
  var press=f.c(f.cashierA);
  var first=d.deposits.release(press,use,f.m("reason","Wrong bill"));
  assertEquals(first,d.deposits.release(press,use,f.m("reason","Wrong bill")),"a repeated press takes it off once");
  code("deposit_use_already_released",()->d.deposits.release(f.c(f.cashierA),use,f.m("reason","Wrong bill")));
  assertEquals(0L,d.applied(dep));assertEquals(0L,n(f.invoice(inv).get("paidMinor")));assertEquals(-3000L,d.net("A_DEP"),"the whole deposit is held again");
  f.billing.cancelInvoice(f.c(f.issuer),inv,f.m("reason","Test"));
  assertEquals(2200L,d.net("A_AR"),"the deposit is off the bill, and the service itself is still owed");assertTrue(d.cancelledHolding().isEmpty());
  // The freed money pays another bill.
  // The service of the cancelled bill is posted again and goes on the next one.
  UUID other=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),other,f.m());d.use(dep,other,2200);assertEquals("SETTLED",f.invoice(other).get("status"));
  assertThrows(RuntimeException.class,()->host.admin().update("UPDATE medicuria_operations.m19_deposit_application_releases SET amount_minor=1 WHERE cell_id=? AND facility_id=?",f.cell,f.fac));
  f.balancedLedger();
 }

 /** A bill settled by the deposit is owed again once it is taken off. */
 @Test void aSettledBillIsOwedAgain(){
  ready();var d=new Desk(false);var f=d.f;UUID acct=f.account(),inv=d.bill(acct);f.openShift(f.cashierA,0);
  UUID use=d.use(d.deposit(acct,2200),inv,2200);assertEquals("SETTLED",f.invoice(inv).get("status"));
  d.deposits.release(f.c(f.cashierA),use,f.m("reason","Wrong bill"));
  assertEquals("ISSUED",f.invoice(inv).get("status"));assertNotEquals("PAID",f.billing.clearance.account(f.cashierA,acct).get("state"));
  f.balancedLedger();
 }

 /** A bill cancelled before V1970 with a used deposit is listed, and put right without touching the bill. */
 @Test void aBillCancelledBeforeWithADepositOnItIsListedAndPutRight(){
  ready();var d=new Desk(false);var f=d.f;UUID acct=f.account(),inv=d.bill(acct);f.openShift(f.cashierA,0);
  UUID dep=d.deposit(acct,3000),use=d.use(dep,inv,1000);
  // The row as the earlier version left it: triggers are off for this one statement only.
  host.admin().execute((java.sql.Connection c)->{try(var s=c.createStatement()){
   s.execute("SET session_replication_role=replica");
   try{s.execute("UPDATE medicuria_operations.m19_invoices SET status='CANCELLED',cancelled_at=now(),cancelled_by='"+f.issuer.actor()+"',cancel_reason='Test' WHERE invoice_id='"+inv+"'");}
   finally{s.execute("SET session_replication_role=DEFAULT");}
  }return null;});
  assertEquals(use.toString(),((Map<?,?>)d.cancelledHolding().getFirst()).get("applicationId"));
  d.deposits.release(f.c(f.cashierA),use,f.m("reason","The bill was cancelled"));
  assertTrue(d.cancelledHolding().isEmpty());assertEquals(0L,d.applied(dep));
  assertEquals("CANCELLED",f.invoice(inv).get("status"));assertEquals(1000L,n(f.invoice(inv).get("paidMinor")),"the cancelled bill keeps its figures");
  f.balancedLedger();
 }

 @Test void anEntryWrittenByHandStandsOnItsOwnDay(){
  ready();var d=new Desk(false);var f=d.f;var accountant=f.actor("m19:post","m19:read");
  java.util.function.Function<String,Map<String,Object>> entry=day->f.m("journalCode","OD","label","Test adjustment","currency","XTS","postedAt",day+"T12:00:00Z",
   "lines",List.of(f.m("accountCode","A_CASH","debitMinor",500L),f.m("accountCode","A_BANK","creditMinor",500L)));
  LocalDate past=LocalDate.now(ZoneOffset.UTC).minusMonths(2).withDayOfMonth(10);
  d.ledger.postManualJournal(f.c(accountant),entry.apply(past.toString()));
  var row=host.admin().queryForMap("SELECT posted_at=?::timestamptz AS own_day,recorded_at>now()-interval '1 hour' AS written_now FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND kind='MANUAL_JOURNAL'",past+"T12:00:00Z",f.cell,f.fac);
  assertEquals(true,row.get("own_day"));assertEquals(true,row.get("written_now"));
  assertTrue(((List<?>)((Map<?,?>)d.ledger.checks(accountant).get("entriesOnAnotherDay")).get("items")).isEmpty());
  // Only an entry by hand may stand on an earlier day.
  assertThrows(RuntimeException.class,()->host.admin().update("INSERT INTO medicuria_operations.m19_journals(cell_id,facility_id,journal_id,kind,source_type,source_id,currency,posted_by,posted_at) VALUES(?,?,?,'PAYMENT','PAYMENT',?,'XTS',?,now()-interval '40 days')",
   f.cell,f.fac,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID()));
  f.balancedLedger();
 }

 @Test void cashGivenBackIsNeverMoreThanTheDrawerHolds(){
  ready();var d=new Desk(false);var f=d.f;UUID acct=f.account();
  f.openShift(f.cashierA,0);UUID dep=d.deposit(acct,3000);
  UUID pay=f.id(f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"ms-"+UUID.randomUUID(),"receivedMinor",2200),"paymentId");
  UUID back=f.id(d.deposits.requestRefund(f.c(f.cashierA),dep,f.m("amountMinor",3000,"reason","Test")),"refundId"),
   money=f.id(f.cashier.requestRefund(f.c(f.cashierA),pay,f.m("amountMinor",2200,"reason","Test")),"refundId");
  d.deposits.decideRefund(f.c(f.supervisor),back,f.m("decision","APPROVE"));f.cashier.decideRefund(f.c(f.supervisor),money,f.m("decision","APPROVE"));
  // The next cashier has 2199 in the drawer: neither amount can leave it.
  var next=f.actor("m19:cashier","m19:read");f.openShift(next,2199);
  code("cash_exceeds_drawer",()->d.deposits.settleRefund(f.c(next),back,f.m("settlementRef","TEST")));
  code("cash_exceeds_drawer",()->f.cashier.settleRefund(f.c(next),money,f.m("settlementRef","TEST")));
  // The first drawer holds 5200: both leave it, and nothing is left.
  d.deposits.settleRefund(f.c(f.cashierA),back,f.m("settlementRef","TEST"));f.cashier.settleRefund(f.c(f.cashierA),money,f.m("settlementRef","TEST"));
  assertEquals(0L,d.net("A_CASH"));
  f.balancedLedger();
 }

 /** A list or an export that stops says so, and stops at the same rows each time. */
 @Test void aListThatStopsSaysSo(){
  ready();var d=new Desk(false);var f=d.f;UUID owes=f.id(f.invoice(f.issuedInvoice()),"accountId");
  assertEquals(false,d.ledger.subledger(f.cashierA,"PATIENTS","XTS").get("truncated"));
  assertEquals(false,d.ledger.exportJournals(f.cashierA,"XTS",null,null).get("truncated"));
  host.admin().update("INSERT INTO medicuria_operations.m19_accounts(cell_id,facility_id,account_id,patient_ref,currency,created_by) SELECT ?,?,gen_random_uuid(),gen_random_uuid(),'XTS',? FROM generate_series(1,500)",f.cell,f.fac,UUID.randomUUID());
  var cut=d.ledger.subledger(f.cashierA,"PATIENTS","XTS");var items=(List<?>)cut.get("items");
  assertEquals(true,cut.get("truncated"));assertEquals(500,items.size());
  assertEquals(2200L,n(((Map<?,?>)items.getFirst()).get("balanceMinor")),"who owes most stays on the list: "+owes);
  assertEquals(items,d.ledger.subledger(f.cashierA,"PATIENTS","XTS").get("items"));
 }

 /** The takings of an open shift leave out a transfer found not received, as the closing and the reports do. */
 @Test void theTakingsOfAnOpenShiftLeaveOutMoneyThatNeverArrived(){
  ready();var d=new Desk(false);var f=d.f;f.openShift(f.cashierA,0);
  UUID pay=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",500,"ms-"+UUID.randomUUID(),"externalRef","TR-"+UUID.randomUUID()),"paymentId");
  java.util.function.Supplier<Map<?,?>> open=()->(Map<?,?>)f.cashier.shifts(f.cashierA,"OPEN").getFirst();
  assertEquals(1L,n(open.get().get("receiptsCount")));
  f.cashier.notReceived(f.c(f.actor("m19:payment_verify","m19:read")),pay,f.m("reason","not on the statement"));
  assertEquals(0L,n(open.get().get("receiptsCount")));assertEquals(List.of(),open.get().get("takenByTender"));
 }

 @Test void moneyOfAPaymentNotConfirmedYetIsNotGivenAwayASecondTime(){
  ready();var d=new Desk(true);var f=d.f;UUID inv=f.issuedInvoice();
  f.gw.nextCharge=new PaymentGateway.Result(PaymentGateway.Outcome.TIMEOUT,null,null,"timeout");
  f.pay(f.cashierA,inv,"CARDX",2000,"ms-gw","externalRef","slip-1");
  code("credit_note_exceeds_balance",()->f.billing.creditNote(f.c(f.issuer),inv,f.m("amountMinor",201,"reason","Test")));
  f.billing.creditNote(f.c(f.issuer),inv,f.m("amountMinor",200,"reason","Test"));
  f.balancedLedger();
 }

 /** The insurance desk names the patient and the visit as the bill shows them: the insurer's money settles that bill once. */
 @Test void anInsurersPaymentFromTheDeskSettlesTheBillOfTheVisitOnce(){
  ready();var d=new Desk(false);var f=d.f;
  UUID patient=UUID.randomUUID(),visit=UUID.randomUUID(),claim=UUID.randomUUID();String payer=UUID.randomUUID().toString(),shown=visit.toString().substring(0,8).toUpperCase();
  UUID acct=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"encounterRef",visit.toString(),"currency","XTS")),"accountId"),inv=d.bill(acct);
  code("claim_visit_not_found",()->f.billing.settleClaim(f.c(f.payer),claim.toString(),2200,"XTS","BANK-1",null,payer,UUID.randomUUID(),shown));
  code("claim_visit_not_found",()->f.billing.settleClaim(f.c(f.payer),claim.toString(),2200,"XTS","BANK-1",null,payer,patient,"ENC-1"));
  code("settlement_amount_mismatch",()->f.billing.settleClaim(f.c(f.payer),claim.toString(),2201,"XTS","BANK-1",null,payer,patient,shown));
  var press=f.c(f.payer);
  var first=f.billing.settleClaim(press,claim.toString(),2200,"XTS","BANK-1",null,payer,patient,shown);
  assertEquals(first,f.billing.settleClaim(press,claim.toString(),2200,"XTS","BANK-1",null,payer,patient,shown));
  code("idempotency_collision",()->f.billing.settleClaim(press,claim.toString(),2200,"XTS","BANK-2",null,payer,patient,shown));
  assertEquals("SETTLED",f.invoice(inv).get("status"));assertEquals(2200L,d.net("A_CLEAR"));assertEquals(0L,d.net("A_AR"));
  // The same money under another claim finds nothing left to pay.
  assertThrows(RuntimeException.class,()->f.billing.settleClaim(f.c(f.payer),UUID.randomUUID().toString(),2200,"XTS","BANK-1",null,payer,patient,shown));
  assertEquals(2200L,d.net("A_CLEAR"));f.balancedLedger();
 }
}
