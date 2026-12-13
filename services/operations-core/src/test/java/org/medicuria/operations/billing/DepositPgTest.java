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
  assertEquals(List.of("REJECTED","SETTLED"),d.deposits.refunds(f.cashierA,null).stream().map(x->x.get("status").toString()).sorted().toList());
  assertEquals(0L,((Number)f.cashier.submitShift(f.c(f.cashierA),shift,f.m()).get("expectedCashMinor")).longValue(),"3000 in, 3000 back out of the drawer");
  assertEquals("CLOSED",f.billing.closeAccount(f.c(f.clerk),acct).get("status"),"nothing held any more: the account closes");
  f.balancedLedger();
 }

 @Test void anotherFacilitySeesNoDepositToApplyOrRefund(){
  ready();var d=new Desk();var f=d.f;
  UUID acct=f.account();f.openShift(f.cashierA,0);
  UUID dep=d.deposit(acct,1000);
  var other=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:cashier","m19:refund_request","m19:read"));
  code("not_found",()->d.deposits.requestRefund(new BillingCore.Cmd(other,UUID.randomUUID()),dep,f.m("amountMinor",100,"reason","Test")));
  assertTrue(d.deposits.refunds(other,null).isEmpty());
 }
}
