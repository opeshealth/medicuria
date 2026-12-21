package org.medicuria.operations.billing;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Consultation fee charged at reception (V1277, setting consultation_fee_charge_point=RECEPTION) on real PostgreSQL (restricted runtime role,
 * FORCE RLS). The clinical read is not part of this test: arrivals are handed to {@link ReceptionArrivalCharges#store} as the worker would after
 * reading consultation.arrival.identified. Synthetic fixtures only. Runs when MEDICURIA_OPS_PG_TEST=1, as the other billing PostgreSQL tests.
 */
final class ReceptionArrivalChargesPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 private final class Desk {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ChargeCaptureService capture=new ChargeCaptureService(f.core,f.billing);
  final ConsultationFeeService fees=new ConsultationFeeService(f.core,f.billing,f.cashier);
  final ReceptionArrivalCharges reception=new ReceptionArrivalCharges(f.core,capture);
  final OperationWorkflow.Actor m03=f.actor("m19:clearance_read"),desk=f.actor("m19:cashier","m19:issue","m19:read");
  final UUID receptionist=UUID.randomUUID();
  boolean identify(UUID arrival,UUID patient,String intent,String reason){
   return reception.store(f.cell,f.fac,new ReceptionArrivalCharges.Arrival(arrival,patient,Instant.now(),intent,reason,receptionist));
  }
  void priceAndDraft(){capture.price(f.cell,f.fac,50);fees.prepare(f.cell,f.fac,50);}
  Map<String,Object> row(UUID visit){
   @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)fees.worklist(desk,false,0,200).get("items");
   return items.stream().filter(x->visit.toString().equals(x.get("visitRef"))).findFirst().orElse(null);
  }
  long count(String sql,Object... args){return host.admin().queryForObject(sql,Long.class,args);}
 }

 @Test void theShippedChargePointIsTriage(){
  ready();var d=new Desk();
  assertEquals("TRIAGE",d.reception.chargePoint(d.f.cell,d.f.fac));
 }

 @Test void sendToCashierChargesOncePerArrivalAndPaymentClearsTheArrival(){
  ready();var d=new Desk();var f=d.f;
  f.cfg("service-tariffs",f.m("sourceKind",ConsultationFeeService.KIND,"sourceCode","ARRIVAL","chargeCode","CC2"));
  UUID arrival=UUID.randomUUID(),patient=UUID.randomUUID();
  assertTrue(d.identify(arrival,patient,"SEND_TO_CASHIER",null));
  // the overlap re-reads the same arrival: no second item, no second choice row, no second audit
  assertFalse(d.identify(arrival,patient,"SEND_TO_CASHIER",null));
  assertEquals(1L,d.count("SELECT count(*) FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_ref=?",f.cell,f.fac,arrival));
  assertEquals(1L,d.count("SELECT count(*) FROM medicuria_operations.m19_arrival_payment_intents WHERE cell_id=? AND facility_id=? AND arrival_ref=?",f.cell,f.fac,arrival));
  assertEquals(1L,d.count("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE cell_id=? AND facility_id=? AND entity_type='ARRIVAL_PAYMENT' AND entity_id=?",f.cell,f.fac,arrival));
  d.priceAndDraft();
  // the account is opened on the arrival id, so the queue gate asks with the arrival and is held until payment
  assertEquals(arrival,host.admin().queryForObject("SELECT visit_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=?",UUID.class,f.cell,f.fac,patient));
  var row=d.row(arrival);
  assertEquals("AWAITING_PAYMENT",row.get("state"));assertEquals("SEND_TO_CASHIER",row.get("paymentIntent"));
  assertEquals(false,f.billing.clearance.visit(d.m03,arrival,patient).get("cleared"));
  f.openShift(d.desk,0);
  d.fees.collect(f.c(d.desk),arrival,f.m("tenderCode","CASH","amountMinor",500,"receivedMinor",500,"businessKey","k-rec"));
  var c=f.billing.clearance.visit(d.m03,arrival,patient);
  assertEquals("PAID",c.get("state"));assertEquals(true,c.get("cleared"));
  f.balancedLedger();
 }

 @Test void insuranceCheckedIsNotedOnTheFee(){
  ready();var d=new Desk();UUID arrival=UUID.randomUUID(),patient=UUID.randomUUID();
  assertTrue(d.identify(arrival,patient,"INSURANCE_CHECKED",null));
  assertEquals("INSURANCE_CHECKED",d.row(arrival).get("paymentIntent"));
  // no outbox event: only a deferred payment is followed up elsewhere
  assertEquals(0L,d.count("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE cell_id=? AND facility_id=? AND entity_id=?",d.f.cell,d.f.fac,arrival));
 }

 @Test void emergencyPayLaterIsAnAuditedAppendOnlyDeferralThatClearsTheQueue(){
  ready();var d=new Desk();var f=d.f;UUID arrival=UUID.randomUUID(),patient=UUID.randomUUID();
  assertTrue(d.identify(arrival,patient,"EMERGENCY_PAY_LATER","Unconscious on arrival"));
  var stored=host.admin().queryForMap("SELECT pay_later_reason,decided_by FROM medicuria_operations.m19_arrival_payment_intents WHERE cell_id=? AND facility_id=? AND arrival_ref=?",f.cell,f.fac,arrival);
  assertEquals("Unconscious on arrival",stored.get("pay_later_reason"));assertEquals(d.receptionist,stored.get("decided_by"));
  assertEquals(1L,d.count("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE cell_id=? AND facility_id=? AND entity_id=? AND event_type='m19.consultation_fee.deferred'",f.cell,f.fac,arrival));
  var c=f.billing.clearance.visit(d.m03,arrival,patient);
  assertEquals("PAY_LATER",c.get("state"));assertEquals(true,c.get("cleared"));
  // another patient never borrows the deferral
  assertNotEquals("PAY_LATER",f.billing.clearance.visit(d.m03,arrival,UUID.randomUUID()).get("state"));
  // the debt stays: the fee item exists and is listed with its reason
  assertEquals("Unconscious on arrival",d.row(arrival).get("payLaterReason"));
  // append-only, even for the database owner
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("UPDATE medicuria_operations.m19_arrival_payment_intents SET pay_later_reason='x' WHERE arrival_ref=?",arrival));
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_arrival_payment_intents WHERE arrival_ref=?",arrival));
 }

 /** V1279: the unpaid list shows emergencies first at both charge points, and the mark charges nothing. */
 @Test void theUnpaidListShowsEmergenciesFirstWithWhatTheBillIsFor(){
  ready();var d=new Desk();var f=d.f;UUID calm=f.issuedInvoice(),urgent=f.issuedInvoice(),arrival=UUID.randomUUID();
  UUID patient=host.admin().queryForObject("SELECT a.patient_ref FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts a ON a.cell_id=i.cell_id AND a.facility_id=i.facility_id AND a.account_id=i.account_id WHERE i.invoice_id=?",UUID.class,urgent);
  var seen=new ReceptionArrivalCharges.Arrival(arrival,patient,Instant.now().minusSeconds(3600),"EMERGENCY_PAY_LATER","Unconscious on arrival",d.receptionist);
  assertTrue(d.reception.mark(f.cell,f.fac,seen));assertFalse(d.reception.mark(f.cell,f.fac,seen));
  assertEquals(0L,d.count("SELECT count(*) FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=?",f.cell,f.fac));
  var page=d.capture.unpaid(d.desk,0,50);
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)page.get("items");
  assertEquals(1L,((Number)page.get("emergencyTotal")).longValue());assertEquals(2,items.size());
  assertEquals(urgent,items.getFirst().get("invoiceId"));assertEquals(true,items.getFirst().get("emergency"));assertEquals("EMERGENCY",items.getFirst().get("visitKind"));
  assertEquals(calm,items.getLast().get("invoiceId"));assertEquals(false,items.getLast().get("emergency"));assertNull(items.getLast().get("visitKind"));
  assertEquals("OTHER",items.getFirst().get("orderCategory"));
  assertEquals(List.of(Map.of("category","OTHER","amountMinor",2200L)),items.getFirst().get("categories"));
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("UPDATE medicuria_operations.m19_patient_arrivals SET emergency=false WHERE arrival_ref=?",arrival));
 }

 @Test void aDeferralWithoutAReasonIsRefusedByTheDatabase(){
  ready();var d=new Desk();
  assertThrows(org.springframework.dao.DataAccessException.class,()->d.identify(UUID.randomUUID(),UUID.randomUUID(),"EMERGENCY_PAY_LATER",null));
 }

 @Test void theDatabaseRefusesAChargePointOtherThanTriageOrReception(){
  ready();var d=new Desk();
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update(
   "INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','consultation_fee_charge_point','\"CASHIER\"'::jsonb,?)",
   d.f.cell,d.f.fac,UUID.randomUUID()));
 }
}
