package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/** Services cancelled after billing captured them, transfers that never came, and who collects (V1330), on real PostgreSQL. Synthetic fixtures from {@link BillingPgTest.Fx}. */
final class CancelledServicesPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}

 /** One hospital that prices a laboratory test at 1000 + 200 tax for two (CC1 x 2 = 2200). */
 private final class Lab {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ChargeCaptureService capture=new ChargeCaptureService(f.core,f.billing);
  final CancelledServices cancelled=new CancelledServices(f.core,f.billing);
  final UUID patient=UUID.randomUUID(),test=UUID.randomUUID();
  Lab(){f.cfg("service-tariffs",f.m("sourceKind","LAB_TEST","sourceCode","TEST-1","chargeCode","CC1"));
   assertTrue(capture.record(f.cell,f.fac,new ChargeCaptureService.Item("LAB_TEST",test,"TEST-1","Synthetic test",patient,null,BigDecimal.valueOf(2),Instant.now())));}
  Lab priced(){assertEquals(1,capture.price(f.cell,f.fac,10));return this;}
  boolean cancel(){return cancelled.apply(f.cell,f.fac,"LAB_TEST",new CancelledServices.Cancelled(test,Instant.now()));}
  UUID account(){return host.admin().queryForObject("SELECT account_id FROM medicuria_operations.m19_accounts WHERE facility_id=? AND patient_ref=?",UUID.class,f.fac,patient);}
  String item(String column){return host.admin().queryForObject("SELECT "+column+" FROM medicuria_operations.m19_billable_items WHERE facility_id=? AND source_ref=?",String.class,f.fac,test);}
  String charge(){return host.admin().queryForObject("SELECT status FROM medicuria_operations.m19_charges WHERE facility_id=? AND source_ref=?",String.class,f.fac,test.toString());}
  /** Making the bill payable also issues it: the cashier's job holds m19:issue as well. */
  UUID bill(OperationWorkflow.Actor cashier){
   var desk=new OperationWorkflow.Actor(cashier.actor(),f.cell,f.fac,Set.of("m19:cashier","m19:issue","m19:read"));
   return f.id(f.billing.payableInvoice(f.c(desk),account(),f.m("expectedMinor",2200)),"invoiceId");
  }
  @SuppressWarnings("unchecked") List<Map<String,Object>> toCorrect(){return (List<Map<String,Object>>)cancelled.toCorrect(f.cashierA,0,50).get("items");}
 }

 @Test void aServiceCancelledBeforeItsPriceIsNeverCharged(){
  ready();var l=new Lab();
  assertTrue(l.cancel());assertFalse(l.cancel(),"a second reading changes nothing");
  assertEquals("VOID",l.item("status"));assertEquals(0,l.capture.price(l.f.cell,l.f.fac,10));assertEquals(0,l.f.count("m19_charges"));
 }
 @Test void anUnpaidChargeLeavesTheBillByItself(){
  ready();var l=new Lab().priced();
  assertTrue(l.cancel());
  assertEquals("REVERSED",l.charge());assertEquals("REMOVED",l.item("cancel_outcome"));assertTrue(l.toCorrect().isEmpty());
  assertEquals(0,l.f.count("m19_journals"),"it never reached the ledger");
  var issued=new Lab().priced();UUID inv=issued.bill(issued.f.cashierA);
  assertTrue(issued.cancel());
  assertEquals("CANCELLED",issued.f.invoice(inv).get("status"));assertEquals("REVERSED",issued.charge());issued.f.balancedLedger();
 }
 @Test void aPaidOneIsListedAndTheRefundCorrectsTheBill(){
  ready();var l=new Lab().priced();var f=l.f;UUID inv=l.bill(f.cashierA);f.openShift(f.cashierA,0);
  UUID payment=f.id(f.pay(f.cashierA,inv,"CASH",2200,"paid-then-cancelled","receivedMinor",2200),"paymentId");
  assertTrue(l.cancel());
  assertEquals("INVOICED",l.charge(),"nobody's money is touched without a person");
  var row=l.toCorrect().getFirst();
  assertEquals(payment.toString(),String.valueOf(row.get("paymentId")));assertEquals(2200L,((Number)row.get("amountMinor")).longValue());assertEquals(false,row.get("refundOpen"));
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",2200,"reason","Service cancelled","correctBill",true)),"refundId");
  assertEquals(true,l.toCorrect().getFirst().get("refundOpen"));
  f.cashier.decideRefund(f.c(f.supervisor),refund,f.m("decision","APPROVE"));
  f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","SLIP-1"));
  assertEquals(0L,((Number)f.invoice(inv).get("patientDueMinor")).longValue(),"the patient does not owe it again");
  assertTrue(l.toCorrect().isEmpty());f.balancedLedger();
 }
 @Test void aTransferThatNeverCameIsOwedAgain(){
  ready();var f=host.new Fx(false).configured();UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  UUID payment=f.id(f.pay(f.cashierA,inv,"BANK",2200,"never-came","externalRef","TRANSFER-000009"),"paymentId");
  assertEquals(1,f.cashier.payments(f.supervisor,null,null,true).size());
  var checker=f.actor("m19:payment_verify","m19:read");var same=new OperationWorkflow.Actor(f.cashierA.actor(),f.cell,f.fac,Set.of("m19:payment_verify"));
  code("maker_checker_violation",()->f.cashier.notReceived(f.c(same),payment,f.m("reason","not on the statement")));
  var c=f.c(checker);
  assertEquals("NOT_RECEIVED",f.cashier.notReceived(c,payment,f.m("reason","not on the statement")).get("status"));
  assertEquals("NOT_RECEIVED",f.cashier.notReceived(c,payment,f.m("reason","not on the statement")).get("status"),"a retry is a replay");
  assertEquals(2200L,((Number)f.invoice(inv).get("patientDueMinor")).longValue());assertTrue(f.cashier.payments(f.supervisor,null,null,true).isEmpty());f.balancedLedger();
 }
 @Test void whoPostsAChargeMayCollectItUnlessTheHospitalSaysNo(){
  ready();var f=host.new Fx(false).configured();UUID account=f.account();f.postedCharge(account,"CC1",2);
  var one=new OperationWorkflow.Actor(f.clerk.actor(),f.cell,f.fac,Set.of("m19:cashier","m19:issue","m19:read"));
  assertEquals("ISSUED",f.billing.payableInvoice(f.c(one),account,f.m()).get("status"),"as shipped");
  UUID next=f.account();f.postedCharge(next,"CC1",2);
  f.setting("cashier_collects_own_posted_charges",0);
  code("maker_checker_violation",()->f.billing.payableInvoice(f.c(one),next,f.m()));
  f.setting("cashier_collects_own_posted_charges",1);
  assertEquals("ISSUED",f.billing.payableInvoice(f.c(one),next,f.m()).get("status"));
 }
 @Test void theRefusedPartOfAClaimReturnsToThePatientOrIsWrittenOff(){
  ready();
  for(int off:new int[]{0,1}){
   var f=host.new Fx(false).configured();UUID inv=f.issuedInvoice();String claim=UUID.randomUUID().toString();
   if(off==1)f.setting("claim_refused_part_written_off",1);
   f.billing.allocatePayerShare(f.c(f.payer),inv,"PAYER-X",claim,2000,"BK-"+claim);
   f.billing.settleClaim(f.c(f.payer),claim,1500,"XTS","PAY-1");
   assertEquals(off==1?200L:700L,((Number)f.invoice(inv).get("patientDueMinor")).longValue());f.balancedLedger();
  }
 }
}
