package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * What a patient's advance deposit becomes (V511, billing review fault 2), on real PostgreSQL with the restricted runtime role and FORCE RLS.
 * Synthetic fixtures only. Runs when MEDICURIA_OPS_PG_TEST=1, as the other M19 database tests.
 */
final class DepositPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 /** The refusal code, whichever layer refuses (a missing permission is a WorkflowViolation, a billing rule a BillingException). */
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}

 private final class Desk {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final FolioService folios=new FolioService(f.core,f.billing,new ChargeCaptureService(f.core,f.billing),(c,x)->Optional.of(ZoneOffset.UTC),
   ()->Instant.now().minus(Duration.ofDays(30)),Clock.systemUTC());
  final DepositService deposits=new DepositService(f.core,f.billing);
  final OperationWorkflow.Actor both=f.actor("m19:cashier","m19:refund_request","m19:refund_approve","m19:read");
  Desk(){
   f.cfg("ledger-accounts",f.m("code","A_DEP","name","Test deposits","accountType","LIABILITY","normalSide","CREDIT"));
   f.cfg("system-accounts",f.m("role","PATIENT_DEPOSITS","accountCode","A_DEP"));
  }
  UUID deposit(UUID acct,long amount){
   @SuppressWarnings("unchecked") Map<String,Object> d=(Map<String,Object>)folios.collectDeposit(f.c(f.cashierA),acct,f.m("amountMinor",amount,"tenderCode","CASH")).get("deposit");
   return UUID.fromString(d.get("depositId").toString());
  }
  UUID transferred(UUID acct,long amount,String number){
   @SuppressWarnings("unchecked") Map<String,Object> d=(Map<String,Object>)folios.collectDeposit(f.c(f.cashierA),acct,f.m("amountMinor",amount,"tenderCode","BANK","externalRef",number)).get("deposit");
   assertEquals(false,d.get("verified"),"a transfer waits for its check");
   return UUID.fromString(d.get("depositId").toString());
  }
  Map<String,Object> row(UUID dep){
   return f.core.scoped(f.cashierA,()->f.core.jdbc.queryForMap("SELECT amount_minor,applied_minor,refunded_minor FROM medicuria_operations.m19_folio_deposits WHERE cell_id=? AND facility_id=? AND deposit_id=?",f.cell,f.fac,dep));
  }
  long net(String account){
   return f.core.scoped(f.cashierA,()->f.core.jdbc.queryForObject("SELECT COALESCE(sum(credit_minor-debit_minor),0) FROM medicuria_operations.m19_journal_lines WHERE cell_id=? AND facility_id=? AND account_code=?",Long.class,f.cell,f.fac,account));
  }
  UUID refunded(UUID dep,long amount){
   UUID r=f.id(deposits.requestRefund(f.c(f.cashierA),dep,f.m("amountMinor",amount,"reason","Test: patient discharged")),"refundId");
   deposits.decideRefund(f.c(f.supervisor),r,f.m("decision","APPROVE"));
   deposits.settleRefund(f.c(f.cashierA),r,f.m("settlementRef","TEST-CASH"));
   return r;
  }
 }

 @Test void aDepositSettlesABillLikeAPaymentAndOnlyOnce(){
  ready();var d=new Desk();var f=d.f;
  UUID acct=f.account();f.postedCharge(acct,"CC1",2);
  UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv,f.m());   // 2200 due
  f.openShift(f.cashierA,0);
  UUID dep=d.deposit(acct,3000);
  code("deposit_amount_exceeds_due",()->d.deposits.apply(f.c(f.cashierA),dep,f.m("invoiceId",inv.toString(),"amountMinor",2500)));
  code("capability_denied",()->d.deposits.apply(f.c(f.supervisor),dep,f.m("invoiceId",inv.toString(),"amountMinor",100)));
  var cmd=f.c(f.cashierA);
  var first=d.deposits.apply(cmd,dep,f.m("invoiceId",inv.toString(),"amountMinor",1000));
  assertEquals(first,d.deposits.apply(cmd,dep,f.m("invoiceId",inv.toString(),"amountMinor",1000)),"a retry after a lost reply applies once");
  assertEquals(1L,f.count("m19_deposit_applications"));
  assertEquals(1000L,((Number)f.invoice(inv).get("paidMinor")).longValue());
  d.deposits.apply(f.c(f.cashierA),dep,f.m("invoiceId",inv.toString(),"amountMinor",1200));
  assertEquals("SETTLED",f.invoice(inv).get("status"),"a bill paid in full from the deposit is settled");
  code("invoice_not_issued",()->d.deposits.apply(f.c(f.cashierA),dep,f.m("invoiceId",inv.toString(),"amountMinor",1)));
  assertEquals(2200L,((Number)d.row(dep).get("applied_minor")).longValue());
  assertEquals(800L,d.net("A_DEP"),"4191 keeps only what was not applied");
  // payment clearance counts the applied deposit as money received
  assertEquals("PAID",f.billing.clearance.account(f.cashierA,acct).get("state"));
  // the database refuses an edit or a second spending of the same money
  var admin=f.core.jdbc;
  assertThrows(RuntimeException.class,()->f.core.scoped(f.cashierA,()->admin.update("UPDATE medicuria_operations.m19_deposit_applications SET amount_minor=1 WHERE cell_id=? AND facility_id=?",f.cell,f.fac)));
  assertThrows(RuntimeException.class,()->f.core.scoped(f.cashierA,()->admin.update("UPDATE medicuria_operations.m19_folio_deposits SET applied_minor=0 WHERE cell_id=? AND facility_id=? AND deposit_id=?",f.cell,f.fac,dep)));
  assertThrows(RuntimeException.class,()->f.core.scoped(f.cashierA,()->admin.update("UPDATE medicuria_operations.m19_folio_deposits SET applied_minor=3001 WHERE cell_id=? AND facility_id=? AND deposit_id=?",f.cell,f.fac,dep)));
  f.balancedLedger();
 }

 /** MONEY-09: a page loaded again sends a new command with the same intention; the money is recorded once. */
 @Test void theSameIntentionIsOneDepositEvenWithANewCommand(){
  ready();var d=new Desk();var f=d.f;UUID acct=f.account();f.openShift(f.cashierA,0);
  String key=UUID.randomUUID().toString();
  var body=f.m("amountMinor",3000,"tenderCode","CASH","businessKey",key);
  @SuppressWarnings("unchecked") var first=(Map<String,Object>)d.folios.collectDeposit(f.c(f.cashierA),acct,body).get("deposit");
  @SuppressWarnings("unchecked") var again=(Map<String,Object>)d.folios.collectDeposit(f.c(f.cashierA),acct,body).get("deposit");
  assertEquals(first.get("depositId"),again.get("depositId"));assertEquals(first.get("receiptNumber"),again.get("receiptNumber"));
  assertEquals(1L,f.count("m19_folio_deposits"));
  code("idempotency_collision",()->d.folios.collectDeposit(f.c(f.cashierA),acct,f.m("amountMinor",3001,"tenderCode","CASH","businessKey",key)));
  // the same amount as a new intention is new money
  d.folios.collectDeposit(f.c(f.cashierA),acct,f.m("amountMinor",3000,"tenderCode","CASH","businessKey",UUID.randomUUID().toString()));
  assertEquals(2L,f.count("m19_folio_deposits"));
  // a direct payment that opens the patient's account
  String patient=UUID.randomUUID().toString(),direct=UUID.randomUUID().toString();
  var pay=f.m("patientRef",patient,"currency","XTS","amountMinor",500,"tenderCode","CASH","description","Test other payment","businessKey",direct);
  d.folios.directPayment(f.c(f.cashierA),pay);d.folios.directPayment(f.c(f.cashierA),pay);
  assertEquals(3L,f.count("m19_folio_deposits"),"the repeated direct payment is recorded once");
  f.balancedLedger();
 }

 @Test void whatIsLeftIsGivenBackBySomeoneElsesApprovalAndLeavesTheDrawer(){
  ready();var d=new Desk();var f=d.f;
  UUID acct=f.account();
  UUID shift=f.openShift(f.cashierA,0);
  UUID dep=d.deposit(acct,3000);
  code("account_has_held_deposits",()->f.billing.closeAccount(f.c(f.clerk),acct));
  code("deposit_amount_exceeds_held",()->d.deposits.requestRefund(f.c(f.cashierA),dep,f.m("amountMinor",3001,"reason","Test")));
  // nobody approves money out for themselves
  UUID own=f.id(d.deposits.requestRefund(f.c(d.both),dep,f.m("amountMinor",500,"reason","Test")),"refundId");
  code("maker_checker_violation",()->d.deposits.decideRefund(f.c(d.both),own,f.m("decision","APPROVE")));
  code("deposit_refund_already_open",()->d.deposits.requestRefund(f.c(f.cashierA),dep,f.m("amountMinor",100,"reason","Test")));
  code("reason_required",()->d.deposits.decideRefund(f.c(f.supervisor),own,f.m("decision","REJECT")));
  d.deposits.decideRefund(f.c(f.supervisor),own,f.m("decision","REJECT","note","Test: not asked by the patient"));
  code("invalid_state",()->d.deposits.settleRefund(f.c(f.cashierA),own,f.m("settlementRef","X")));
  // the whole deposit back, in cash, from the cashier's own drawer
  UUID r=f.id(d.deposits.requestRefund(f.c(f.cashierA),dep,f.m("amountMinor",3000,"reason","Test: patient discharged")),"refundId");
  d.deposits.decideRefund(f.c(f.supervisor),r,f.m("decision","APPROVE"));
  var cmd=f.c(f.cashierA);
  var settled=d.deposits.settleRefund(cmd,r,f.m("settlementRef","TEST-CASH"));
  assertEquals(settled,d.deposits.settleRefund(cmd,r,f.m("settlementRef","TEST-CASH")),"a retry after a lost reply pays out once");
  assertEquals(3000L,((Number)d.row(dep).get("refunded_minor")).longValue());
  assertEquals(0L,d.net("A_DEP"));
  assertTrue(d.deposits.refunds(f.cashierA,null).stream().allMatch(x->x.get("requestedBy")!=null),"the list says who asked");
  assertEquals(List.of("REJECTED","SETTLED"),d.deposits.refunds(f.cashierA,null).stream().map(x->x.get("status").toString()).sorted().toList());
  // The same two in the sums of a period (one day wider on each side: the hospital's day and the clock may differ).
  var day=java.time.LocalDate.now(java.time.ZoneOffset.UTC);String from=day.minusDays(1).toString(),to=day.plusDays(1).toString();
  var sums=(Map<?,?>)((List<?>)f.cashier.refundTotals(f.cashierA,from,to).get("currencies")).getFirst();
  assertEquals(List.of(2L,3000L,0L,500L),List.of(sums.get("asked"),sums.get("paidBackMinor"),sums.get("waitingMinor"),sums.get("refusedMinor")));
  assertEquals(List.of(Map.of("reason","Test","amountMinor",3000L)),sums.get("byReason"));
  assertEquals(2,d.deposits.refunds(f.cashierA,null,from,to).size());assertEquals(0,d.deposits.refunds(f.cashierA,null,day.plusDays(2).toString(),null).size());
  assertEquals(List.of(),f.cashier.refundTotals(f.cashierA,day.plusDays(2).toString(),day.plusDays(3).toString()).get("currencies"));
  code("invalid_period",()->f.cashier.refundTotals(f.cashierA,from,null));code("period_too_long",()->f.cashier.refundTotals(f.cashierA,day.minusDays(400).toString(),to));
  assertEquals(0L,((Number)f.cashier.submitShift(f.c(f.cashierA),shift,f.m()).get("expectedCashMinor")).longValue(),"3000 in, 3000 back out of the drawer");
  assertEquals("CLOSED",f.billing.closeAccount(f.c(f.clerk),acct).get("status"),"nothing held any more: the account closes");
  f.balancedLedger();
 }

 @Test void aTransferredDepositIsConfirmedMoneyOnlyAfterASecondPersonsCheck(){
  ready();var d=new Desk();var f=d.f;var checker=f.actor("m19:payment_verify","m19:read");
  UUID acct=f.account();f.postedCharge(acct,"CC1",2);
  UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv,f.m());   // 2200 due
  UUID dep=d.transferred(acct,2200,"trf 100200");
  d.deposits.apply(f.c(f.cashierA),dep,f.m("invoiceId",inv.toString(),"amountMinor",2200));
  assertEquals("SETTLED",f.invoice(inv).get("status"));
  var before=f.billing.clearance.account(f.cashierA,acct);
  assertEquals("UNVERIFIED_ELECTRONIC",before.get("state"));assertEquals(2200L,((Number)before.get("unverifiedMinor")).longValue());
  assertEquals(1,((List<?>)before.get("unverifiedDeposits")).size());
  code("capability_denied",()->d.deposits.verify(f.c(f.cashierA),dep,f.m("evidenceRef","ST-1")));
  var own=new OperationWorkflow.Actor(f.cashierA.actor(),f.cell,f.fac,Set.of("m19:payment_verify"));
  code("maker_checker_violation",()->d.deposits.verify(f.c(own),dep,f.m("evidenceRef","ST-1")));
  // the database refuses the person who received it as well
  var direct=assertThrows(RuntimeException.class,()->f.core.scoped(own,()->f.core.jdbc.update("INSERT INTO medicuria_operations.m19_deposit_verifications(cell_id,facility_id,deposit_id,evidence_ref,verified_by) VALUES(?,?,?,'ST-1',?)",f.cell,f.fac,dep,own.actor())));
  assertTrue(String.valueOf(direct.getMessage()).contains("m19_verification_not_allowed"),direct.getMessage());
  var cmd=f.c(checker);
  var done=d.deposits.verify(cmd,dep,f.m("evidenceRef","ST-1"));
  assertEquals(done,d.deposits.verify(cmd,dep,f.m("evidenceRef","ST-1")),"a retry after a lost reply checks once");
  code("deposit_already_verified",()->d.deposits.verify(f.c(checker),dep,f.m("evidenceRef","ST-2")));
  var after=f.billing.clearance.account(f.cashierA,acct);
  assertEquals("PAID",after.get("state"));assertEquals(2200L,((Number)after.get("confirmedMinor")).longValue());assertTrue(((List<?>)after.get("unverifiedDeposits")).isEmpty());
  // cash needs no check
  f.openShift(f.cashierA,0);UUID cash=d.deposit(acct,100);
  code("verification_not_applicable",()->d.deposits.verify(f.c(checker),cash,f.m("evidenceRef","ST-3")));
  f.balancedLedger();
 }

 @Test void aTransactionNumberBelongsToOneReceiptWhetherPaymentOrDeposit(){
  ready();var d=new Desk();var f=d.f;
  UUID inv=f.issuedInvoice(),other=f.issuedInvoice(),acct=f.account();f.openShift(f.cashierA,0);
  UUID paid=f.id(f.pay(f.cashierA,inv,"BANK",1000,"TN-1","externalRef","trf-55 01"),"paymentId");
  assertEquals(paid,f.id(f.pay(f.cashierA,inv,"BANK",1000,"TN-1","externalRef","trf-55 01"),"paymentId"),"a retry of the same payment is not a second use");
  code("external_ref_reused",()->f.pay(f.cashierA,other,"BANK",1000,"TN-2","externalRef","TRF-5501"));
  code("external_ref_reused",()->d.transferred(acct,500,"Trf-55 01"));
  // two parts of one payment, and a part whose number is on an earlier receipt: nothing at all is taken
  var twice=f.m("invoiceId",other.toString(),"businessKey","TN-3","legs",List.of(f.m("tenderCode","BANK","amountMinor",100,"externalRef","TRF-9"),f.m("tenderCode","BANK","amountMinor",100,"externalRef","trf-9")));
  code("external_ref_reused",()->f.cashier.payBatch(f.c(f.cashierA),twice));
  var used=f.m("invoiceId",other.toString(),"businessKey","TN-4","legs",List.of(f.m("tenderCode","CASH","amountMinor",100,"receivedMinor",100),f.m("tenderCode","BANK","amountMinor",100,"externalRef","TRF-5501")));
  code("external_ref_reused",()->f.cashier.payBatch(f.c(f.cashierA),used));
  assertEquals(1L,f.count("m19_payments"));
  // the database refuses it when the service is not asked
  var direct=assertThrows(RuntimeException.class,()->f.core.scoped(f.cashierA,()->f.core.jdbc.update("INSERT INTO medicuria_operations.m19_payments(cell_id,facility_id,payment_id,invoice_id,tender_code,amount_minor,currency,business_key,external_ref,status,created_by) "+
   "VALUES(?,?,?,?,'BANK',100,'XTS','TN-5','TRF-5501','INITIATED',?)",f.cell,f.fac,UUID.randomUUID(),other,f.cashierA.actor())));
  assertTrue(String.valueOf(direct.getMessage()).contains("m19_external_ref_reused"),direct.getMessage());
  // refunded in full: the number may be typed again, on the right bill
  UUID r=f.id(f.cashier.requestRefund(f.c(f.cashierA),paid,f.m("amountMinor",1000,"reason","Test: wrong bill")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),r,f.m("decision","APPROVE"));f.cashier.settleRefund(f.c(f.cashierA),r,f.m("settlementRef","TEST"));
  assertEquals("CONFIRMED",f.pay(f.cashierA,other,"BANK",1000,"TN-6","externalRef","TRF-5501").get("status"));
  f.balancedLedger();
 }

 @Test void dayTotalsCountEveryPaymentNotTheFirstTwoHundred(){
  ready();var d=new Desk();var f=d.f;f.openShift(f.cashierA,0);
  UUID acct=f.account();f.postedCharge(acct,"CC1",300);
  UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv,f.m());
  for(int i=0;i<205;i++)f.pay(f.cashierA,inv,"CASH",10,"DT-"+i,"receivedMinor",10);
  f.pay(f.cashierA,inv,"BANK",500,"DT-B","externalRef","TRF-DAY");
  assertEquals(200,f.cashier.payments(f.cashierA,null,null).size(),"the list stops at 200");
  var t=f.cashier.totals(f.cashierA,7);
  @SuppressWarnings("unchecked") var one=((List<Map<String,Object>>)t.get("currencies")).getFirst();
  assertEquals("XTS",one.get("currency"));assertEquals(2550L,one.get("todayMinor"));assertEquals(206L,one.get("todayReceipts"));
  assertEquals(7,((List<?>)one.get("byDay")).size());
  @SuppressWarnings("unchecked") var ways=(List<Map<String,Object>>)one.get("byTender");
  assertEquals(List.of("BANK","CASH"),ways.stream().map(x->x.get("tenderCode")).toList());
  assertEquals(500L,ways.get(0).get("toCheckMinor"));assertEquals(0L,ways.get(1).get("toCheckMinor"));
  @SuppressWarnings("unchecked") var kinds=(List<Map<String,Object>>)one.get("byCategory");
  assertEquals(2550L,kinds.stream().mapToLong(x->((Number)x.get("amountMinor")).longValue()).sum(),"the categories add up to the money received");
  code("invalid_days",()->f.cashier.totals(f.cashierA,0));code("capability_denied",()->f.cashier.totals(f.actor("m19:cashier"),1));
 }

 /** The one currency of today's totals. */
 @SuppressWarnings("unchecked") private static Map<String,Object> day(BillingPgTest.Fx f){return ((List<Map<String,Object>>)f.cashier.totals(f.cashierA,7).get("currencies")).getFirst();}
 @Test void dayTotalsAgreeWithTheShiftAfterADepositAndARefund(){
  ready();var d=new Desk();var f=d.f;UUID shift=f.openShift(f.cashierA,0),acct=f.account();
  UUID dep=d.deposit(acct,3000);
  var t=day(f);
  assertEquals("XTS",t.get("currency"),"a day with deposits only still lists its currency");
  assertEquals(0L,t.get("todayMinor"));assertEquals(3000L,t.get("todayDepositsMinor"));assertEquals(1L,t.get("todayDepositReceipts"));assertEquals(0L,t.get("todayGivenBackMinor"));
  f.postedCharge(acct,"CC1",1);
  UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv,f.m());
  UUID payment=f.id(f.pay(f.cashierA,inv,"CASH",10,"AG-1","receivedMinor",10),"paymentId");
  d.refunded(dep,1000);
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",4,"reason","SERVICE_NOT_GIVEN")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),refund,f.m("decision","APPROVE"));f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","drawer"));
  t=day(f);
  assertEquals(10L,t.get("todayMinor"));assertEquals(3000L,t.get("todayDepositsMinor"));assertEquals(1004L,t.get("todayGivenBackMinor"));
  @SuppressWarnings("unchecked") var last=((List<Map<String,Object>>)t.get("byDay")).getLast();assertEquals(3000L,last.get("depositsMinor"));
  assertEquals(1L,last.get("depositReceipts"));assertEquals(1L,last.get("receipts"),"the receipts of payments stay their own number");
  // The hours of today add up to the same deposits and the same money given back as the day.
  @SuppressWarnings("unchecked") var hours=(List<Map<String,Object>>)t.get("byHour");
  assertEquals(((Number)t.get("todayDepositsMinor")).longValue(),hours.stream().mapToLong(h->((Number)h.get("depositsMinor")).longValue()).sum());
  assertEquals(((Number)t.get("todayGivenBackMinor")).longValue(),hours.stream().mapToLong(h->((Number)h.get("givenBackMinor")).longValue()).sum());
  @SuppressWarnings("unchecked") var ways=(List<Map<String,Object>>)t.get("depositsByTender");
  assertEquals("CASH",ways.getFirst().get("tenderCode"));assertEquals(3000L,ways.getFirst().get("amountMinor"));
  long drawer=((Number)f.cashier.submitShift(f.c(f.cashierA),shift,f.m()).get("expectedCashMinor")).longValue();
  assertEquals(drawer,(Long)t.get("todayMinor")+(Long)t.get("todayDepositsMinor")-(Long)t.get("todayGivenBackMinor"),"the day and the drawer are the same money");
 }
 @Test void aTransferThatNeverArrivedIsNotMoneyGivenBack(){
  ready();var d=new Desk();var f=d.f;UUID dep=d.transferred(f.account(),700,"TRF-NEVER");
  d.transferred(f.account(),200,"TRF-CAME");
  d.deposits.notReceived(f.c(f.actor("m19:payment_verify")),dep,f.m("reason","Test: not on the statement"));
  UUID payment=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",300,"NR-1","externalRef","TRF-NEVER-2"),"paymentId");
  f.pay(f.cashierA,f.issuedInvoice(),"BANK",50,"NR-2","externalRef","TRF-CAME-2");
  f.cashier.notReceived(f.c(f.actor("m19:payment_verify")),payment,f.m("reason","Test: not on the statement"));
  var t=day(f);
  assertEquals(0L,t.get("todayGivenBackMinor"));
  assertEquals(50L,t.get("todayMinor"),"what never arrived is not money received");assertEquals(200L,t.get("todayDepositsMinor"));
  @SuppressWarnings("unchecked") var hour=(List<Map<String,Object>>)t.get("byHour");
  assertEquals(50L,hour.stream().mapToLong(h->((Number)h.get("amountMinor")).longValue()).sum());assertEquals(200L,hour.stream().mapToLong(h->((Number)h.get("depositsMinor")).longValue()).sum());
  @SuppressWarnings("unchecked") var ways=(List<Map<String,Object>>)t.get("byTender");
  assertEquals(50L,ways.getFirst().get("toCheckMinor"),"nor does it wait for a check any more");
  // The director's figures say the same: neither received nor paid back.
  var figures=new M19MoneyFigures(f.core);var director=f.actor("gov:read");var from=Instant.now().minusSeconds(3600);var to=from.plusSeconds(7200);
  var sum=figures.summary(director,from,to).stream().filter(x->"XTS".equals(x.get("currency"))).findFirst().orElseThrow();
  assertEquals(50L,((Number)sum.get("revenueMinor")).longValue());assertEquals(200L,((Number)sum.get("depositsMinor")).longValue());assertEquals(0L,((Number)sum.get("paidBackMinor")).longValue());
  var way=(Map<?,?>)((List<?>)figures.byMethod(director,from,to).get("items")).getFirst();
  assertEquals(250L,way.get("receivedMinor"));assertEquals(0L,way.get("paidBackMinor"));
 }
 @Test void theDailyReportCountsDepositsAsTheReportsPageDoes(){
  ready();var d=new Desk();var f=d.f;f.openShift(f.cashierA,0);
  UUID dep=d.deposit(f.account(),3000);d.refunded(dep,1000);
  f.pay(f.cashierA,f.issuedInvoice(),"CASH",500,"DR-1","receivedMinor",500);
  UUID never=d.transferred(f.account(),700,"TRF-NEVER-3");d.deposits.notReceived(f.c(f.actor("m19:payment_verify")),never,f.m("reason","Test: not on the statement"));
  var print=new BillingPrintService(f.core,f.billing);var p=f.actor("m19:print","m19:read");
  String id=(String)print.createTemplate(f.c(f.maker),f.m("docCode","DOC-M19-09","locale","en","issuerName","Test Hospital","footerText","TEST","legalNoticeText","TEST")).get("templateId");
  print.approveTemplate(f.c(f.approver),UUID.fromString(id));
  var from=Instant.now().minusSeconds(3600);var doc=print.printDailyReport(f.c(p),from,from.plusSeconds(7200),"en");
  @SuppressWarnings("unchecked") var snap=(Map<String,Object>)print.document(p,UUID.fromString((String)doc.get("documentId"))).get("snapshot");
  var net=(Map<?,?>)((List<?>)snap.get("netByCurrency")).getFirst();var t=day(f);
  assertEquals(500,((Number)net.get("paidMinor")).intValue());assertEquals(3000,((Number)net.get("depositsMinor")).intValue());assertEquals(1000,((Number)net.get("refundedMinor")).intValue());
  assertEquals((Long)t.get("todayMinor")+(Long)t.get("todayDepositsMinor")-(Long)t.get("todayGivenBackMinor"),((Number)net.get("netMinor")).longValue(),"the paper and the page say the same");
  String html=(String)doc.get("html");assertTrue(html.contains("Deposits given back"));assertTrue(html.contains("25.00 XTS"));
 }

 @Test void anotherFacilitySeesNoDepositToApplyOrRefund(){
  ready();var d=new Desk();var f=d.f;
  UUID acct=f.account();f.openShift(f.cashierA,0);
  UUID dep=d.deposit(acct,1000);
  var other=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:cashier","m19:refund_request","m19:read"));
  code("not_found",()->d.deposits.requestRefund(new BillingCore.Cmd(other,UUID.randomUUID()),dep,f.m("amountMinor",100,"reason","Test")));
  assertTrue(d.deposits.refunds(other,null).isEmpty());
 }

 /** What billing tells the statistics: a payment and a deposit apart, a refund, and a transfer that never came nowhere. */
 @Test void whatMovedInAPeriodIsTheMoneyOfTheTotals(){
  ready();var d=new Desk();var f=d.f;f.openShift(f.cashierA,0);
  d.refunded(d.deposit(f.account(),3000),1000);
  f.pay(f.cashierA,f.issuedInvoice(),"CASH",10,"MV-1","receivedMinor",10);
  UUID never=d.transferred(f.account(),700,"TRF-MV");
  d.deposits.notReceived(f.c(f.actor("m19:payment_verify")),never,f.m("reason","Test: not on the statement"));
  var money=new M19MoneyFigures(f.core);Instant from=Instant.now().minus(Duration.ofHours(1)),to=Instant.now().plus(Duration.ofHours(1));
  assertEquals(List.of("BILL_PAYMENT XTS CASH 10 1","DEPOSIT XTS CASH 3000 1","PAID_BACK XTS null 1000 1"),
   money.between(f.actor("ops:statistics_read"),from,to).stream().map(x->x.kind()+" "+x.currency()+" "+x.tender()+" "+x.amountMinor()+" "+x.receipts()).toList());
  code("capability_denied",()->money.between(f.actor("m19:cashier"),from,to));
 }
}
