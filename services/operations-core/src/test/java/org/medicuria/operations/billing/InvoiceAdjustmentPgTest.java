package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Invoice-screen payer allocation on real PostgreSQL (reuses the BillingPgTest facility fixture). Synthetic identities only. */
final class InvoiceAdjustmentPgTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 @Test void allocationReplayIsOneAllocationAndScopeAndPermissionAreEnforced(){
  ready();
  BillingPgTest.Fx f=new BillingPgTest().new Fx(false).configured();
  UUID inv=f.issuedInvoice();
  var svc=new InvoiceAdjustmentService(f.billing);
  Cmd c=f.c(f.payer);
  var a1=svc.allocate(c,inv,f.m("payerRef","payer-1","amountMinor",1000));
  assertEquals("ALLOCATED",a1.status());
  // same Idempotency-Key (same command) is a replay: same allocation, one row, one ledger entry
  var a2=svc.allocate(c,inv,f.m("payerRef","payer-1","amountMinor",1000));
  assertEquals(a1.allocationId(),a2.allocationId());
  assertEquals(1,f.count("m19_payer_allocations"));
  f.balancedLedger();
  // same key with a different request is refused
  assertEquals("idempotency_collision",assertThrows(BillingException.class,()->svc.allocate(c,inv,f.m("payerRef","payer-1","amountMinor",999))).getMessage());
  // unknown fields are refused, not ignored
  assertEquals("unknown_field",assertThrows(BillingException.class,()->svc.allocate(f.c(f.payer),inv,f.m("payerRef","p","amountMinor",1,"businessKey","x"))).getMessage());
  // a cashier without m19:payer is refused
  assertThrows(WorkflowViolation.class,()->svc.allocate(f.c(f.cashierA),inv,f.m("payerRef","payer-1","amountMinor",10)));
  // another facility cannot see the invoice
  var intruder=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:payer","m19:read"));
  assertThrows(BillingException.class,()->svc.allocate(new Cmd(intruder,UUID.randomUUID()),inv,f.m("payerRef","payer-1","amountMinor",10)));
  assertEquals(1,f.count("m19_payer_allocations"));
 }

 /** MONEY-14, V1396: another share than the agreed one is refused; with the right and a reason it is kept with both; not checked ones reach finance. */
 @Test void theAgreedShareIsHeldAndWhatWasNotCheckedIsShownToFinance(){
  ready();
  BillingPgTest.Fx f=new BillingPgTest().new Fx(false).configured();
  var svc=new InvoiceAdjustmentService(f.billing);
  var shares=new AgreedShare(f.core,"",tools.jackson.databind.json.JsonMapper.builder().build(),3000);
  var clerk=f.actor("m19:payer_share","m19:read");var officer=f.actor("m19:payer_share","m19:coverage_approve","m19:read");
  var eighty=new AgreedShare.Answer(true,8000);   // 2200 due, the insurer pays 1760
  UUID agreed=f.issuedInvoice(),other=f.issuedInvoice(),unread=f.issuedInvoice(),off=f.issuedInvoice();
  assertEquals("share_not_agreed",assertThrows(BillingException.class,()->svc.allocate(f.c(clerk),agreed,f.m("payerRef","payer-1","amountMinor",2200),eighty)).getMessage());
  assertEquals(0,f.count("m19_payer_allocations"));
  svc.allocatePercent(f.c(clerk),agreed,f.m("payerRef","payer-1","percentBp",8000),eighty);
  assertEquals("share_reason_required",assertThrows(BillingException.class,()->svc.allocate(f.c(officer),other,f.m("payerRef","payer-1","amountMinor",1000),eighty)).getMessage());
  Cmd c=f.c(officer);var body=f.m("payerRef","payer-1","amountMinor",1000,"reason","Ceiling reached");
  var first=svc.allocate(c,other,body,eighty);
  assertEquals(first.allocationId(),svc.allocate(c,other,body,AgreedShare.Answer.UNREAD).allocationId(),"a retry is a replay, never judged again");
  svc.allocate(f.c(clerk),unread,f.m("payerRef","payer-1","amountMinor",2200),AgreedShare.Answer.UNREAD);
  assertEquals(3,f.count("m19_payer_share_checks"));
  assertThrows(WorkflowViolation.class,()->shares.toCheck(clerk));
  @SuppressWarnings("unchecked") var list=(List<Map<String,Object>>)shares.toCheck(officer).get("items");
  assertEquals(Set.of("DIFFERENT","NOT_CHECKED"),new HashSet<>(list.stream().map(x->x.get("outcome")).toList()));
  assertEquals("Ceiling reached",list.stream().filter(x->"DIFFERENT".equals(x.get("outcome"))).findFirst().orElseThrow().get("reason"));
  // the hospital may switch the rule off
  f.setting("insurer_share_follows_agreement",0);
  svc.allocate(f.c(clerk),off,f.m("payerRef","payer-1","amountMinor",2200),eighty);
  assertEquals(3,f.count("m19_payer_share_checks"));
  f.balancedLedger();
 }

 /** DIR-D-18: the day by way of payment, from the payments and the insurer shares themselves. */
 @Test void theDayIsCountedByWayOfPayment(){
  ready();
  BillingPgTest.Fx f=new BillingPgTest().new Fx(false).configured();
  var figures=new M19MoneyFigures(f.core);var director=f.actor("gov:read");
  var from=java.time.Instant.now().minusSeconds(3600);var to=from.plusSeconds(7200);
  assertEquals(Map.of("items",List.of(),"insurers",List.of()),figures.byMethod(director,from,to));
  f.openShift(f.cashierA,0);
  f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"by-method","receivedMinor",2200);
  new InvoiceAdjustmentService(f.billing).allocate(f.c(f.payer),f.issuedInvoice(),f.m("payerRef","payer-1","amountMinor",1500));
  var r=figures.byMethod(director,from,to);
  var cash=(Map<?,?>)((List<?>)r.get("items")).getFirst();
  assertEquals(1,((List<?>)r.get("items")).size(),"a way of payment that moved no money has no row");
  assertEquals("CASH",cash.get("method"));assertEquals(2200L,cash.get("receivedMinor"));assertEquals(0L,cash.get("paidBackMinor"));
  var insurer=(Map<?,?>)((List<?>)r.get("insurers")).getFirst();
  assertEquals(1500L,insurer.get("billedMinor"));assertEquals(0L,insurer.get("settledMinor"));
  assertThrows(WorkflowViolation.class,()->figures.byMethod(f.actor("m19:cashier"),from,to));
 }
}
