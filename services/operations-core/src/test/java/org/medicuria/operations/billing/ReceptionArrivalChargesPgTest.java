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

 @Test void theShippedChargePointIsReceptionAndAStoredChoiceIsKept(){
  ready();var d=new Desk();
  assertEquals("RECEPTION",d.reception.chargePoint(d.f.cell,d.f.fac));
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','consultation_fee_charge_point','\"TRIAGE\"'::jsonb,?)",d.f.cell,d.f.fac,UUID.randomUUID());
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

 /** No consultation fee in the price list: the patient goes on, the cashier's list says that it is not set, and nobody waits for a payment. */
 @Test void withoutAConsultationFeeTheArrivalGoesOnAndTheCashierIsTold(){
  ready();var d=new Desk();UUID arrival=UUID.randomUUID(),patient=UUID.randomUUID();
  assertTrue(d.identify(arrival,patient,"SEND_TO_CASHIER",null));d.priceAndDraft();
  assertEquals("NOT_CONFIGURED",d.row(arrival).get("state"));
  var c=d.f.billing.clearance.visit(d.m03,arrival,patient);
  assertEquals("FEE_NOT_CONFIGURED",c.get("state"));assertEquals(true,c.get("cleared"));
 }

 /**
  * One coming, one fee, whichever is read first and across a change of the charge point: the case opened from the arrival, a case opened apart before or
  * after the arrival, a patient who walked straight into triage, and an arrival from before the change whose case is opened after it.
  */
 @Test void oneComingHasOneFeeWhateverTheChargePoint()throws Exception{
  ready();var d=new Desk();var f=d.f;var admin=host.admin();UUID tenant=UUID.randomUUID();
  String schema="one_fee_"+UUID.randomUUID().toString().replace("-","");
  try{
   admin.execute("CREATE SCHEMA "+schema);
   admin.execute("CREATE TABLE "+schema+".clinical_outbox(tenant_id uuid,facility_id uuid,aggregate_type text,aggregate_id uuid,event_type text,created_at timestamptz)");
   admin.execute("CREATE TABLE "+schema+".consultation_arrivals(tenant_id uuid,facility_id uuid,arrival_id uuid,patient_id uuid,state text,payment_intent text,pay_later_reason text,updated_by uuid,visit_type text,recorded_at timestamptz)");
   admin.execute("CREATE TABLE "+schema+".medicuria_triage_secure_outbox_quarantine(tenant_id uuid,facility_id uuid,patient_id uuid,case_id uuid,event_type text,created_at timestamptz)");
   var settings=new ChargeCaptureWorker.Settings(f.cell,tenant,f.fac,Instant.now().minusSeconds(86400),"","","","");
   ReceptionArrivalCharges.Opener open=()->{var c=admin.getDataSource().getConnection();c.setAutoCommit(false);try(var s=c.createStatement()){s.execute("SET LOCAL search_path TO "+schema);}return c;};
   java.util.function.BiConsumer<UUID,UUID> arrive=(id,patient)->{
    admin.update("INSERT INTO "+schema+".consultation_arrivals VALUES(?,?,?,?,'REGISTERED','SEND_TO_CASHIER',NULL,?,'NEW_PROBLEM',clock_timestamp())",tenant,f.fac,id,patient,d.receptionist);
    admin.update("INSERT INTO "+schema+".clinical_outbox VALUES(?,?,'consultation_arrival',?,'consultation.arrival.identified',clock_timestamp())",tenant,f.fac,id);};
   java.util.function.BiConsumer<UUID,UUID> triage=(id,patient)->admin.update("INSERT INTO "+schema+".medicuria_triage_secure_outbox_quarantine VALUES(?,?,?,?,'ARRIVAL',clock_timestamp())",tenant,f.fac,patient,id);
   java.util.function.Function<UUID,List<UUID>> fees=patient->admin.queryForList("SELECT source_ref FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND patient_ref=?",UUID.class,f.cell,f.fac,patient);
   // the case opened from the arrival has its id: the same fee
   UUID one=UUID.randomUUID(),own=UUID.randomUUID();arrive.accept(own,one);
   assertEquals(1,d.reception.read(settings,open));triage.accept(own,one);assertEquals(0,d.reception.cases(settings,open));assertEquals(List.of(own),fees.apply(one));
   // reception first, then a case opened apart
   UUID two=UUID.randomUUID(),desk=UUID.randomUUID();arrive.accept(desk,two);assertEquals(1,d.reception.read(settings,open));
   triage.accept(UUID.randomUUID(),two);assertEquals(0,d.reception.cases(settings,open));assertEquals(List.of(desk),fees.apply(two));
   // the emergency desk first, then reception: the fee stays on the case and the payment choice is kept
   UUID three=UUID.randomUUID(),urgent=UUID.randomUUID(),later=UUID.randomUUID();triage.accept(urgent,three);assertEquals(1,d.reception.cases(settings,open));
   arrive.accept(later,three);assertEquals(0,d.reception.read(settings,open));assertEquals(List.of(urgent),fees.apply(three));
   assertEquals(1L,d.count("SELECT count(*) FROM medicuria_operations.m19_arrival_payment_intents WHERE cell_id=? AND facility_id=? AND arrival_ref=?",f.cell,f.fac,later));
   // straight into triage, never at reception: charged there also when the charge point is reception
   UUID four=UUID.randomUUID(),walked=UUID.randomUUID();triage.accept(walked,four);assertEquals(1,d.reception.cases(settings,open));assertEquals(List.of(walked),fees.apply(four));
   // identified while the charge point was TRIAGE (nobody charged the arrival), triage opened after the change: charged once, on the case
   UUID five=UUID.randomUUID(),before=UUID.randomUUID();
   admin.update("INSERT INTO "+schema+".consultation_arrivals VALUES(?,?,?,?,'REGISTERED','SEND_TO_CASHIER',NULL,?,'NEW_PROBLEM',clock_timestamp())",tenant,f.fac,before,five,d.receptionist);
   triage.accept(before,five);assertEquals(1,d.reception.cases(settings,open));assertEquals(List.of(before),fees.apply(five));
   // everything read again: nothing new
   assertEquals(0,d.reception.read(settings,open));assertEquals(0,d.reception.cases(settings,open));
  }finally{admin.execute("DROP SCHEMA IF EXISTS "+schema+" CASCADE");}
 }

 /** An arrival that cannot be stored: the run counts as failed, the ones after it are charged, and it is charged itself once it can be, however late. */
 @Test void anArrivalThatCannotBeStoredIsTriedAgainAndNeverSkipped()throws Exception{
  ready();var d=new Desk();var f=d.f;var admin=host.admin();UUID tenant=UUID.randomUUID();
  String schema="held_fee_"+UUID.randomUUID().toString().replace("-","");
  try{
   admin.execute("CREATE SCHEMA "+schema);
   admin.execute("CREATE TABLE "+schema+".clinical_outbox(tenant_id uuid,facility_id uuid,aggregate_type text,aggregate_id uuid,event_type text,created_at timestamptz)");
   admin.execute("CREATE TABLE "+schema+".consultation_arrivals(tenant_id uuid,facility_id uuid,arrival_id uuid,patient_id uuid,state text,payment_intent text,pay_later_reason text,updated_by uuid,visit_type text,recorded_at timestamptz)");
   admin.execute("CREATE TABLE "+schema+".medicuria_triage_secure_outbox_quarantine(tenant_id uuid,facility_id uuid,patient_id uuid,case_id uuid,event_type text,created_at timestamptz)");
   var settings=new ChargeCaptureWorker.Settings(f.cell,tenant,f.fac,Instant.now().minusSeconds(86400),"","","","");
   ReceptionArrivalCharges.Opener open=()->{var c=admin.getDataSource().getConnection();c.setAutoCommit(false);try(var s=c.createStatement()){s.execute("SET LOCAL search_path TO "+schema);}return c;};
   UUID bad=UUID.randomUUID(),good=UUID.randomUUID();int hoursAgo=3;
   for(UUID id:List.of(bad,good)){
    admin.update("INSERT INTO "+schema+".consultation_arrivals VALUES(?,?,?,?,'REGISTERED',?,NULL,?,'NEW_PROBLEM',clock_timestamp()-make_interval(hours=>?))",tenant,f.fac,id,UUID.randomUUID(),id.equals(bad)?"NOT_KNOWN":"SEND_TO_CASHIER",d.receptionist,hoursAgo);
    admin.update("INSERT INTO "+schema+".clinical_outbox VALUES(?,?,'consultation_arrival',?,'consultation.arrival.identified',clock_timestamp()-make_interval(hours=>?))",tenant,f.fac,id,hoursAgo--);
   }
   String items="SELECT count(*) FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_ref=?";
   assertThrows(IllegalStateException.class,()->d.reception.read(settings,open));
   assertEquals(0L,d.count(items,f.cell,f.fac,bad));assertEquals(1L,d.count(items,f.cell,f.fac,good));
   admin.update("UPDATE "+schema+".consultation_arrivals SET payment_intent='SEND_TO_CASHIER' WHERE arrival_id=?",bad);
   assertEquals(1,d.reception.read(settings,open));assertEquals(1L,d.count(items,f.cell,f.fac,bad));
   assertEquals(0,d.reception.read(settings,open));
  }finally{admin.execute("DROP SCHEMA IF EXISTS "+schema+" CASCADE");}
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

 /** The list is worked out in one pass: count and page agree on every page, past the end too, and the mark changes only with the bills. */
 @Test void theUnpaidListCountsExactlyOnEveryPageAndItsMarkFollowsTheBills(){
  ready();var d=new Desk();var f=d.f;
  assertEquals(0L,((Number)d.capture.unpaid(d.desk,0,50).get("total")).longValue());Object none=d.capture.unpaidMark(d.desk).get("mark");
  UUID first=f.issuedInvoice(),second=f.issuedInvoice(),posted=f.account();f.postedCharge(posted,"CC2",2);
  Object three=d.capture.unpaidMark(d.desk).get("mark");assertNotEquals(none,three);assertEquals(three,d.capture.unpaidMark(d.desk).get("mark"));
  var seen=new java.util.ArrayList<Object>();
  for(int at=0;at<4;at++){var page=d.capture.unpaid(d.desk,at,1);assertEquals(3L,((Number)page.get("total")).longValue(),"past the end too");
   for(var row:(List<?>)page.get("items")){seen.add(((Map<?,?>)row).get("rowId"));assertFalse(((Map<?,?>)row).containsKey("listTotal"));}}
  assertEquals(java.util.Set.of(first,second,posted),new java.util.HashSet<>(seen));assertEquals(3,seen.size());
  var one=d.capture.unpaid(d.desk,posted,0,50);assertEquals(1L,((Number)one.get("total")).longValue());
  assertEquals(1000L,((Number)((Map<?,?>)((List<?>)one.get("items")).getFirst()).get("patientDueMinor")).longValue());
  f.postedCharge(posted,"CC2",1);assertNotEquals(three,d.capture.unpaidMark(d.desk).get("mark"),"a new charge on a bill already listed");
  assertThrows(RuntimeException.class,()->d.capture.unpaidMark(f.actor("m19:capture")));
 }

 @Test void aDeferralWithoutAReasonIsRefusedByTheDatabase(){
  ready();var d=new Desk();
  assertThrows(org.springframework.dao.DataAccessException.class,()->d.identify(UUID.randomUUID(),UUID.randomUUID(),"EMERGENCY_PAY_LATER",null));
 }

 // ------------------------------------------------------------------ V1321: one fee per arrival, from its consultation point
 /** Reception desk whose hospital priced the general fee (CC2, 500), cardiology (CC1, 1000 + 10% tax) and the follow-up at the test clinic (CCF, 200). */
 private final class Points {
  final Desk d=new Desk();final BillingPgTest.Fx f=d.f;
  final ConsultationFeePoints points=new ConsultationFeePoints(f.core,f.billing,d.capture);
  final UUID arrival=UUID.randomUUID(),patient=UUID.randomUUID();
  Points(){
   f.cfg("charge-codes",f.m("code","CCF","description","Test follow-up","currency","XTS","revenueAccountCode","A_REV"));
   f.cfg("tariff-prices",f.m("chargeCode","CCF","currency","XTS","unitPriceMinor",200,"effectiveFrom",Instant.now().minusSeconds(3600).toString(),"basisRef","TEST-TARIFF"));
   link("ARRIVAL","CC2");link("CARDIO","CC1");link("CLINIC:FOLLOW_UP","CCF");
   assertTrue(d.identify(arrival,patient,"SEND_TO_CASHIER",null));
  }
  void link(String source,String code){f.cfg("service-tariffs",f.m("sourceKind",ConsultationFeeService.KIND,"sourceCode",source,"chargeCode",code));}
  boolean at(String point,String visitType){return points.apply(f.cell,f.fac,new ConsultationFeePoints.Seen(arrival,point,visitType,false));}
  /** Charge codes of the fees that stand for this arrival: there must never be more than one. */
  List<String> live(){return host.admin().queryForList("SELECT charge_code FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND source_ref=? AND status<>'REVERSED'",String.class,f.cell,f.fac,arrival.toString());}
  long audits(String action){return d.count("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE cell_id=? AND facility_id=? AND entity_type='CONSULTATION_FEE' AND entity_id=? AND action=?",f.cell,f.fac,arrival,action);}
  Object due(){return d.row(arrival).get("amountDueMinor");}
  void pay(long amount){f.openShift(d.desk,0);d.fees.collect(f.c(d.desk),arrival,f.m("tenderCode","CASH","amountMinor",amount,"receivedMinor",amount,"businessKey","k-"+UUID.randomUUID()));}
 }

 @Test void anArrivalPaysTheFeeOfItsPointAndOnlyThatOne(){
  ready();var p=new Points();
  assertTrue(p.at("CARDIO","NEW_PROBLEM"));p.d.priceAndDraft();
  assertEquals(List.of("CC1"),p.live());assertEquals(1100L,((Number)p.due()).longValue());
  // a retry, the overlap and another pass charge nothing more
  assertFalse(p.d.identify(p.arrival,p.patient,"SEND_TO_CASHIER",null));assertFalse(p.at("CARDIO","NEW_PROBLEM"));p.d.priceAndDraft();
  assertEquals(List.of("CC1"),p.live());assertEquals(1L,p.f.count("m19_charges"));
 }

 @Test void thePointWithItsVisitTypeWinsAndAPointWithoutAFeePaysTheGeneralFee(){
  ready();var follow=new Points();follow.at("CLINIC","FOLLOW_UP");follow.d.priceAndDraft();assertEquals(List.of("CCF"),follow.live());
  var first=new Points();first.at("CLINIC","NEW_PROBLEM");first.d.priceAndDraft();assertEquals(List.of("CC2"),first.live());
  var unknown=new Points();assertFalse(unknown.at(null,null));unknown.d.priceAndDraft();assertEquals(List.of("CC2"),unknown.live());
 }

 @Test void aPointChangedBeforePaymentLeavesTheOneRightFeeAndMayChangeBack(){
  ready();var p=new Points();p.d.priceAndDraft();assertEquals(List.of("CC2"),p.live());
  assertTrue(p.at("CARDIO",null));p.d.priceAndDraft();
  assertEquals(List.of("CC1"),p.live());assertEquals(1100L,((Number)p.due()).longValue());
  // sent back to a point on the general fee, then to cardiology again: always one fee, each change audited
  assertTrue(p.at("CLINIC",null));p.d.priceAndDraft();assertEquals(List.of("CC2"),p.live());assertEquals(500L,((Number)p.due()).longValue());
  assertTrue(p.at("CARDIO",null));p.d.priceAndDraft();assertEquals(List.of("CC1"),p.live());
  assertEquals(3L,p.audits("FEE_CHANGED"));
  assertEquals("AWAITING_PAYMENT",p.d.row(p.arrival).get("state"));
  p.pay(1100);assertEquals("PAID",p.f.billing.clearance.visit(p.d.m03,p.arrival,p.patient).get("state"));
  p.f.balancedLedger();
 }

 @Test void afterPaymentTheFeeIsKeptAndTheChangeIsRecordedOnce(){
  ready();var p=new Points();p.d.priceAndDraft();p.pay(500);
  assertTrue(p.at("CARDIO",null));assertFalse(p.at("CARDIO",null));p.d.priceAndDraft();
  assertEquals(List.of("CC2"),p.live());assertEquals(1L,p.f.count("m19_charges"));
  assertEquals("PAID",p.d.row(p.arrival).get("state"));assertEquals(ConsultationFeePoints.KEPT,p.d.row(p.arrival).get("reason"));
  assertEquals(1L,p.audits("FEE_KEPT"));assertEquals(true,p.f.billing.clearance.visit(p.d.m03,p.arrival,p.patient).get("cleared"));
 }

 @Test void aCancelledArrivalLosesItsUnpaidFeeAndKeepsAPaidOne(){
  ready();var p=new Points();p.d.priceAndDraft();var gone=new ConsultationFeePoints.Seen(p.arrival,"CARDIO",null,true);
  assertTrue(p.points.apply(p.f.cell,p.f.fac,gone));assertFalse(p.points.apply(p.f.cell,p.f.fac,gone));
  assertEquals(List.of(),p.live());assertEquals("CANCELLED",p.d.row(p.arrival).get("state"));p.f.balancedLedger();
  var paid=new Points();paid.d.priceAndDraft();paid.pay(500);
  // The paid fee stands and no money moves; it goes on the cashier's list of cancelled services with its refund request, once.
  var cancelled=new ConsultationFeePoints.Seen(paid.arrival,"CARDIO",null,true);
  assertTrue(paid.points.apply(paid.f.cell,paid.f.fac,cancelled));assertFalse(paid.points.apply(paid.f.cell,paid.f.fac,cancelled));
  assertEquals(List.of("CC2"),paid.live());assertEquals(1L,paid.f.count("m19_refunds"),"asked for, once");paid.f.balancedLedger();
  assertEquals("TO_CORRECT",host.admin().queryForObject("SELECT cancel_outcome FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_ref=?",String.class,paid.f.cell,paid.f.fac,paid.arrival));
 }

 @Test void aChangeThatCannotBeChargedLeavesTheEarlierFeeStanding(){
  ready();var p=new Points();p.d.priceAndDraft();p.link("FREE","CC0");
  assertThrows(BillingException.class,()->p.at("FREE",null));
  assertEquals(List.of("CC2"),p.live());assertEquals("AWAITING_PAYMENT",p.d.row(p.arrival).get("state"));
 }

 @Test void theDatabaseRefusesASecondLiveFeeForOneArrival(){
  ready();var p=new Points();p.d.priceAndDraft();var f=p.f;UUID other=f.account();
  var e=assertThrows(BillingException.class,()->f.billing.capture(f.c(f.clerk),f.m("accountId",other.toString(),"chargeCode","CC1","quantity",1,"sourceKind",ConsultationFeeService.KIND,"sourceRef",p.arrival.toString())));
  assertEquals("charge_already_captured",e.getMessage());
 }

 /**
  * The clinical read of both charge points, on tables that carry only the columns the capture login may read (the clinical database is another
  * service's): the point reception chose, the ticket that moved, two arrivals of one day, a cancelled arrival, and a triage case.
  */
 @Test void theClinicalReadFollowsTheTicketAtBothChargePoints()throws Exception{
  ready();var p=new Points();var f=p.f;UUID tenant=UUID.randomUUID(),cardio=UUID.randomUUID(),clinic=UUID.randomUUID();
  String schema="fee_point_"+UUID.randomUUID().toString().replace("-","");
  var admin=host.admin();
  try{
   admin.execute("CREATE SCHEMA "+schema);
   admin.execute("CREATE TABLE "+schema+".consultation_points(tenant_id uuid,facility_id uuid,point_id uuid,code text)");
   admin.execute("CREATE TABLE "+schema+".consultation_arrivals(tenant_id uuid,facility_id uuid,arrival_id uuid,patient_id uuid,point_id uuid,state text,visit_type text,recorded_at timestamptz,updated_by uuid)");
   admin.execute("CREATE TABLE "+schema+".consultation_queue_entries(tenant_id uuid,facility_id uuid,entry_id uuid,patient_id uuid,point_id uuid,triage_case_id uuid,state text,queued_at timestamptz,started_at timestamptz)");
   admin.execute("CREATE TABLE "+schema+".medicuria_triage_secure_outbox_quarantine(tenant_id uuid,facility_id uuid,patient_id uuid,case_id uuid,event_type text,created_at timestamptz)");
   admin.update("INSERT INTO "+schema+".consultation_points VALUES(?,?,?,'CARDIO'),(?,?,?,'CLINIC')",tenant,f.fac,cardio,tenant,f.fac,clinic);
   String arrive="INSERT INTO "+schema+".consultation_arrivals VALUES(?,?,?,?,?,'REGISTERED',?,clock_timestamp()-make_interval(mins=>?))";
   String ticket="INSERT INTO "+schema+".consultation_queue_entries VALUES(?,?,gen_random_uuid(),?,?,?,?,clock_timestamp()-make_interval(mins=>?),NULL)";
   admin.update(arrive,tenant,f.fac,p.arrival,p.patient,cardio,"FOLLOW_UP",10);
   var settings=new ChargeCaptureWorker.Settings(f.cell,tenant,f.fac,Instant.now().minusSeconds(86400),"","","","");
   ReceptionArrivalCharges.Opener open=()->{var c=admin.getDataSource().getConnection();c.setAutoCommit(false);try(var s=c.createStatement()){s.execute("SET LOCAL search_path TO "+schema);}return c;};
   // RECEPTION: the point chosen at identification
   assertEquals(1,p.points.refresh(settings,open));p.d.priceAndDraft();assertEquals(List.of("CC1"),p.live());
   assertEquals(0,p.points.refresh(settings,open));
   // staff move the ticket to another point before payment
   admin.update(ticket,tenant,f.fac,p.patient,cardio,null,"REMOVED",9);admin.update(ticket,tenant,f.fac,p.patient,clinic,null,"WAITING",5);
   assertEquals(1,p.points.refresh(settings,open));p.d.priceAndDraft();assertEquals(List.of("CCF"),p.live());
   // a second arrival of the day: one ticket no longer prices either of them, each keeps its own point
   admin.update(arrive,tenant,f.fac,UUID.randomUUID(),p.patient,clinic,"FOLLOW_UP",4);
   assertEquals(1,p.points.refresh(settings,open));p.d.priceAndDraft();assertEquals(List.of("CC1"),p.live());
   admin.update("UPDATE "+schema+".consultation_arrivals SET state='CANCELLED' WHERE arrival_id=?",p.arrival);
   assertEquals(1,p.points.refresh(settings,open));assertEquals(List.of(),p.live());assertEquals(0,p.points.refresh(settings,open));
   // TRIAGE: the case takes the patient's arrival, then the point triage sent the patient to
   var t=new Points();UUID triage=UUID.randomUUID();
   admin.update("INSERT INTO "+schema+".consultation_points VALUES(?,?,?,'CARDIO'),(?,?,?,'CLINIC')",tenant,t.f.fac,cardio,tenant,t.f.fac,clinic);
   admin.update(arrive,tenant,t.f.fac,t.arrival,t.patient,cardio,"NEW_PROBLEM",10);
   admin.update("UPDATE "+schema+".consultation_arrivals SET patient_id=? WHERE arrival_id=?",UUID.randomUUID(),t.arrival);
   UUID walked=UUID.randomUUID();admin.update(arrive,tenant,t.f.fac,UUID.randomUUID(),walked,cardio,"NEW_PROBLEM",10);
   var at=admin.queryForObject("INSERT INTO "+schema+".medicuria_triage_secure_outbox_quarantine VALUES(?,?,?,?,'ARRIVAL',clock_timestamp()) RETURNING created_at",java.sql.Timestamp.class,tenant,t.f.fac,walked,triage).toInstant();
   assertTrue(t.d.capture.record(t.f.cell,t.f.fac,new ChargeCaptureService.Item(ConsultationFeeService.KIND,triage,ConsultationFeePoints.GENERAL,"Consultation fee",walked,null,java.math.BigDecimal.ONE,at)));
   var there=new ChargeCaptureWorker.Settings(t.f.cell,tenant,t.f.fac,Instant.now().minusSeconds(86400),"","","","");
   t.points.refresh(there,open);
   String stored="SELECT source_code FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_ref=?";
   assertEquals("CARDIO:NEW_PROBLEM",admin.queryForObject(stored,String.class,t.f.cell,t.f.fac,triage));
   admin.update(ticket,tenant,t.f.fac,walked,clinic,triage,"WAITING",0);
   t.points.refresh(there,open);
   assertEquals("CLINIC:NEW_PROBLEM",admin.queryForObject(stored,String.class,t.f.cell,t.f.fac,triage));
  }finally{admin.execute("DROP SCHEMA IF EXISTS "+schema+" CASCADE");}
 }

 @Test void theDatabaseRefusesAChargePointOtherThanTriageOrReception(){
  ready();var d=new Desk();
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update(
   "INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','consultation_fee_charge_point','\"CASHIER\"'::jsonb,?)",
   d.f.cell,d.f.fac,UUID.randomUUID()));
 }
}
