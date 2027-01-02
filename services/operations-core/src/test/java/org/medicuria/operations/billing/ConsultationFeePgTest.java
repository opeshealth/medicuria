package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Consultation fee before triage (V486) on real PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only: the charge code, price
 * and tenders are created by the test through maker-checker. Runs when MEDICURIA_OPS_PG_TEST=1, as the other billing PostgreSQL tests.
 */
final class ConsultationFeePgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(BillingException.class,e).getMessage());}

 private final class Desk {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ChargeCaptureService capture=new ChargeCaptureService(f.core,f.billing);
  final ConsultationFeeService fees=new ConsultationFeeService(f.core,f.billing,f.cashier);
  final OperationWorkflow.Actor m03=f.actor("m19:clearance_read"),desk=f.actor("m19:cashier","m19:issue","m19:read");
  UUID arrive(UUID visit,UUID patient){
   assertTrue(capture.record(f.cell,f.fac,new ChargeCaptureService.Item(ConsultationFeeService.KIND,visit,"ARRIVAL","Consultation fee",patient,null,BigDecimal.ONE,Instant.now())));
   capture.price(f.cell,f.fac,50);fees.prepare(f.cell,f.fac,50);
   return visit;
  }
  Map<String,Object> visit(UUID visit,UUID patient){return f.billing.clearance.visit(m03,visit,patient);}
  Map<String,Object> row(UUID visit,boolean pending){
   @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)fees.worklist(desk,pending,0,200).get("items");
   return items.stream().filter(x->visit.toString().equals(x.get("visitRef"))).findFirst().orElse(null);
  }
  Map<String,Object> collect(UUID visit,long amount,String key){
   return fees.collect(f.c(desk),visit,f.m("tenderCode","CASH","amountMinor",amount,"receivedMinor",amount,"businessKey",key));
  }
 }

 /**
  * Between the arrival and the pricing worker's first try nobody knows yet whether the fee is set up. It is being prepared: not cleared, not
  * collectable, and not reported to the administrator as missing (a busy worker is not a missing fee). Only a failed try says NOT_CONFIGURED.
  */
 @Test void anArrivalThePricingWorkerHasNotTriedYetIsPreparingNotMissing(){
  ready();var d=new Desk();UUID visit=UUID.randomUUID(),patient=UUID.randomUUID();
  assertTrue(d.capture.record(d.f.cell,d.f.fac,new ChargeCaptureService.Item(ConsultationFeeService.KIND,visit,"ARRIVAL","Consultation fee",patient,null,BigDecimal.ONE,Instant.now())));
  var row=d.row(visit,true);
  assertNotNull(row,"listed for the cashier");
  assertEquals("PREPARING",row.get("state"));assertNull(row.get("reason"));assertEquals(false,row.get("collectable"));
  assertEquals(0L,((Number)d.fees.worklist(d.desk,true,0,50).get("notConfigured")).longValue());
  var c=d.visit(visit,patient);
  assertEquals("NO_ACCOUNT",c.get("state"));assertEquals(false,c.get("cleared"));
  code("consultation_fee_not_ready",()->d.collect(visit,500,"k0"));
  // the worker tries, there is no tariff for it: now it is missing, and said so
  d.capture.price(d.f.cell,d.f.fac,50);
  assertEquals("NOT_CONFIGURED",d.row(visit,true).get("state"));
  assertEquals("FEE_NOT_CONFIGURED",d.visit(visit,patient).get("state"));
 }

 /** Reception cancels an arrival whose fee was paid: the cashier's list says so and the refund is asked for, once, decided by somebody else. */
 @Test void aPaidFeeOfACancelledArrivalIsListedForCorrection(){
  ready();var d=new Desk();var f=d.f;UUID visit=UUID.randomUUID(),patient=UUID.randomUUID();
  f.cfg("service-tariffs",f.m("sourceKind",ConsultationFeeService.KIND,"sourceCode","ARRIVAL","chargeCode","CC2"));
  d.arrive(visit,patient);f.openShift(d.desk,0);long due=((Number)d.row(visit,true).get("amountDueMinor")).longValue();d.collect(visit,due,"paid-1");
  var points=new ConsultationFeePoints(f.core,f.billing,d.capture);UUID remover=UUID.randomUUID();var cancelled=new ConsultationFeePoints.Seen(visit,null,null,true,remover);
  assertTrue(points.apply(f.cell,f.fac,cancelled));assertFalse(points.apply(f.cell,f.fac,cancelled),"the next run changes nothing");
  var list=new CancelledServices(f.core,f.billing).toCorrect(d.desk,0,50);
  assertEquals(1L,((Number)list.get("total")).longValue());
  var row=(Map<?,?>)((List<?>)list.get("items")).getFirst();assertEquals(due,((Number)row.get("amountMinor")).longValue());assertEquals(true,row.get("refundOpen"),"already asked for");
  var asked=f.cashier.refunds(d.desk,null);assertEquals(1,asked.size(),"asked once");var r=asked.getFirst();
  assertEquals("REQUESTED",r.get("status"));assertEquals(due,((Number)r.get("amountMinor")).longValue());assertEquals(true,r.get("correctBill"));assertEquals(remover,r.get("requestedBy"));assertNull(r.get("settledAt"),"no money moves by itself");
 }

 /** The page "Consultation fee" in Billing setup opens before and after a fee is set (it answered nothing at all until 22 December 2026). */
 @Test void theFeeSetUpPageOpens(){
  ready();var d=new Desk();
  var page=new ConsultationFeeSetup(d.f.core,null).read(d.desk);   // no clinical link configured: the points are said to be unread
  assertEquals(false,page.get("holdsPatient"));assertEquals(false,page.get("pointsAvailable"));
  assertTrue(((List<?>)page.get("fees")).isEmpty());
 }

 /** Shipped: a price nobody set never stops care. The patient goes on, the reason is kept, and the hospital may choose to hold instead. */
 @Test void anArrivalWithoutAConfiguredFeeGoesOnUnlessTheHospitalHoldsIt(){
  ready();var d=new Desk();UUID visit=UUID.randomUUID(),patient=UUID.randomUUID();
  d.arrive(visit,patient);
  var row=d.row(visit,true);
  assertNotNull(row,"listed for the cashier");
  assertEquals("NOT_CONFIGURED",row.get("state"));assertEquals("service_not_mapped",row.get("reason"));assertNull(row.get("amountDueMinor"));
  assertEquals(1L,((Number)d.fees.worklist(d.desk,true,0,50).get("notConfigured")).longValue());
  var c=d.visit(visit,patient);
  assertEquals("FEE_NOT_CONFIGURED",c.get("state"));assertEquals(true,c.get("cleared"));assertEquals("no-fee-set:"+visit,c.get("decisionRef"));
  assertEquals(false,d.fees.worklist(d.desk,true,0,50).get("holdsPatient"));
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','missing_consultation_fee_holds_patient','1'::jsonb,?)",d.f.cell,d.f.fac,UUID.randomUUID());
  c=d.visit(visit,patient);
  assertEquals("FEE_NOT_CONFIGURED",c.get("state"));assertEquals(false,c.get("cleared"));
  assertEquals(true,d.fees.worklist(d.desk,true,0,50).get("holdsPatient"));
  // another patient's visit reference never borrows this answer
  assertEquals("NO_ACCOUNT",d.visit(visit,UUID.randomUUID()).get("state"));
  code("consultation_fee_not_configured",()->d.collect(visit,500,"k1"));
 }

 @Test void theCashierTakesTheGovernedFeeAndThePaymentClearsTheVisitOnce(){
  ready();var d=new Desk();var f=d.f;
  f.cfg("service-tariffs",f.m("sourceKind",ConsultationFeeService.KIND,"sourceCode","ARRIVAL","chargeCode","CC2"));
  UUID visit=UUID.randomUUID(),patient=UUID.randomUUID();
  d.arrive(visit,patient);
  // the fee is on the account of this visit, posted and drafted by the fee principal; nothing is typed by a person
  assertEquals(visit,host.admin().queryForObject("SELECT a.visit_ref FROM medicuria_operations.m19_accounts a WHERE a.cell_id=? AND a.facility_id=? AND a.patient_ref=?",UUID.class,f.cell,f.fac,patient));
  var row=d.row(visit,true);
  assertEquals("AWAITING_PAYMENT",row.get("state"));assertEquals(500L,((Number)row.get("amountDueMinor")).longValue());assertEquals("XTS",row.get("currency"));assertEquals(true,row.get("collectable"));
  assertEquals("DRAFT",row.get("invoiceStatus"));
  assertEquals(false,d.visit(visit,patient).get("cleared"));
  f.openShift(d.desk,0);
  code("amount_exceeds_balance",()->d.collect(visit,600,"k-over"));
  var paid=d.collect(visit,500,"k-fee");
  assertEquals(visit.toString(),paid.get("visitRef"));
  var c=d.visit(visit,patient);
  assertEquals("PAID",c.get("state"));assertEquals(true,c.get("cleared"));
  // a retry of the same intent returns the same payment and never takes the money twice
  assertEquals(paid.get("paymentId"),d.collect(visit,500,"k-fee").get("paymentId"));
  assertEquals(1L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=?",Long.class,f.cell,f.fac));
  assertNull(d.row(visit,true),"no longer pending");
  assertEquals("PAID",d.row(visit,false).get("state"));
  // the drafter of the invoice is the fee principal and the issuer is the cashier: maker and checker differ
  var inv=host.admin().queryForMap("SELECT drafted_by,issued_by FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=?",f.cell,f.fac);
  assertEquals(ConsultationFeeService.FEE_PRINCIPAL,inv.get("drafted_by"));assertEquals(d.desk.actor(),inv.get("issued_by"));
  f.balancedLedger();
 }

 @Test void theListNeedsReadPermissionAndTheCollectNeedsTheCashier(){
  ready();var d=new Desk();var f=d.f;
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->d.fees.worklist(f.actor("m19:clearance_read"),true,0,10));
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->d.fees.collect(f.c(f.clerk),UUID.randomUUID(),f.m("tenderCode","CASH","amountMinor",1,"businessKey","k")));
  code("invalid_limit",()->d.fees.worklist(d.desk,true,0,500));
 }
}
