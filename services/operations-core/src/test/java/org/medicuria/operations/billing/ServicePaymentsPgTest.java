package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.api.ServicePaymentGate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Payment before service on real PostgreSQL. The clinical rule is a double with the signature of clinical V1249; the rule itself is tested in clinical-core. Synthetic data only. */
final class ServicePaymentsPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 private final class Desk implements AutoCloseable {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ServicePayments pay=new ServicePayments(f.core,f.billing.clearance);
  final OperationWorkflow.Actor m03=f.actor("m19:clearance_read"),theatre=f.actor("m14:case_manage");
  final String schema="pays_later_"+UUID.randomUUID().toString().replace("-","");
  final UUID patient=UUID.randomUUID(),account=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"currency","XTS")),"accountId");
  Desk(){
   var admin=host.admin();
   admin.execute("CREATE SCHEMA "+schema);
   admin.execute("CREATE TABLE "+schema+".later(patient uuid,since timestamptz,until timestamptz)");
   admin.execute("CREATE FUNCTION "+schema+".patient_pays_later(t uuid,f uuid,p uuid,ordered timestamptz DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE AS $x$ SELECT EXISTS(SELECT 1 FROM "+schema+".later l WHERE l.patient=p AND COALESCE(ordered,now()) BETWEEN l.since AND l.until) $x$");
   pay.scope=()->new ChargeCaptureWorker.Settings(f.cell,UUID.randomUUID(),f.fac,Instant.now().minusSeconds(86400),"","","","");
   pay.inUse=()->true;
   answers(true);
  }
  void answers(boolean yes){
   pay.clinical=()->{
    if(!yes)throw new java.sql.SQLException("not reachable");
    var c=host.admin().getDataSource().getConnection();c.setAutoCommit(false);
    try(var s=c.createStatement()){s.execute("SET LOCAL search_path TO "+schema);}
    return c;
   };
  }
  /** The patient is treated before paying between these two moments, in hours from now. */
  void later(int from,int to){host.admin().update("INSERT INTO "+schema+".later VALUES(?,now()+make_interval(hours=>?),now()+make_interval(hours=>?))",patient,from,to);}
  /** One ordered service of 500 on the visit account, ordered so many hours ago. */
  UUID service(String kind,int hoursAgo){
   UUID ref=UUID.randomUUID(),charge=f.postedCharge(account,"CC2",1);
   host.admin().update("INSERT INTO medicuria_operations.m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,quantity,occurred_at,status,charge_id) VALUES(?,?,?,?,'SYN','Synthetic service',?,?,now()-make_interval(hours=>?),'CHARGED',?)",
    f.cell,f.fac,kind,ref,patient,BigDecimal.ONE,hoursAgo,charge);
   return ref;
  }
  UUID bill(){UUID i=f.id(f.billing.draftInvoice(f.c(f.clerk),account),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),i,f.m());return i;}
  @SuppressWarnings("unchecked") Map<String,Object> item(String kind,UUID ref){return ((List<Map<String,Object>>)pay.states(m03,kind,List.of(ref),List.of()).get("items")).getFirst();}
  String state(UUID ref){return String.valueOf(item("LAB_TEST",ref).get("paymentState"));}
  String basis(UUID ref){return pay.ask(theatre,ServicePaymentGate.PROCEDURE,ref,patient,false,null).basis();}
  @Override public void close(){host.admin().execute("DROP SCHEMA "+schema+" CASCADE");}
 }

 @Test void anEmergencyOrAdmittedPatientIsServedAndAnybodyElsePaysFirst(){
  ready();
  try(var d=new Desk()){
   UUID test=d.service("LAB_TEST",0),operation=d.service("PROCEDURE",0);
   assertEquals(List.of(),d.pay.states(d.m03,"LAB_TEST",List.of(test),List.of(d.patient)).get("paysLater"));
   assertEquals("payment_required",assertThrows(WorkflowViolation.class,()->d.basis(operation)).getMessage());
   d.later(-1,1);
   assertEquals(List.of(d.patient.toString()),d.pay.states(d.m03,"LAB_TEST",List.of(test),List.of(d.patient)).get("paysLater"));
   assertEquals("PAYS_LATER",d.basis(operation));
  }
 }
 /** The blood list: a reserved unit that is not paid is named; an emergency, an admitted patient and a silent billing are not. */
 @Test void theListNamesOnlyWhatWouldBeRefusedForPayment(){
  ready();
  try(var d=new Desk()){
   UUID unit=d.service("TRANSFUSION",0),fresh=UUID.randomUUID();
   var asked=Map.of(unit,d.patient,fresh,d.patient);
   assertEquals(Map.of(unit,"NOT_PAID",fresh,"NOT_CHARGED"),d.pay.waiting(d.theatre,"TRANSFUSION",asked));
   d.answers(false);
   assertEquals(Map.of(),d.pay.waiting(d.theatre,"TRANSFUSION",asked),"who is an emergency is not known: the issue would not refuse either");
   d.answers(true);d.later(-1,1);
   assertEquals(Map.of(),d.pay.waiting(d.theatre,"TRANSFUSION",asked));
  }
 }
 /** A recorded transfer lets the service go on as shipped; a hospital that waits for the check gets "not paid" until a second person has done it. */
 @Test void aServiceWaitsForTheCheckOfATransferOnlyWhenTheHospitalSaysSo(){
  ready();
  try(var d=new Desk()){
   UUID test=d.service("LAB_TEST",0),bill=d.bill();
   UUID paid=d.f.id(d.f.pay(d.f.cashierA,bill,"BANK",((Number)d.f.invoice(bill).get("patientDueMinor")).longValue(),"svc-1","externalRef","MOMO-1"),"paymentId");
   assertEquals("PAID",d.state(test));
   d.f.setting("services_accept_unverified_transfer",0);
   assertEquals("NOT_PAID",d.state(test));
   d.f.billing.clearance.verifyPayment(d.f.c(d.f.actor("m19:payment_verify")),paid,d.f.m("evidenceRef","bank statement line 7"));
   assertEquals("PAID",d.state(test));
  }
 }
 /** A transfer that never came is taken off the bill; the cash paid instead lets the service go on. */
 @Test void cashAfterATransferThatNeverCameIsPaid(){
  ready();
  try(var d=new Desk()){
   UUID test=d.service("LAB_TEST",0),bill=d.bill();
   d.f.setting("services_accept_unverified_transfer",0);
   long due=((Number)d.f.invoice(bill).get("patientDueMinor")).longValue();
   UUID never=d.f.id(d.f.pay(d.f.cashierA,bill,"BANK",due,"svc-2","externalRef","MOMO-2"),"paymentId");
   assertEquals("NOT_PAID",d.state(test));
   d.f.cashier.notReceived(d.f.c(d.f.actor("m19:payment_verify")),never,d.f.m("reason","Test: not on the statement"));
   d.f.openShift(d.f.cashierA,0);
   d.f.pay(d.f.cashierA,bill,"CASH",due,"svc-3","receivedMinor",due);
   assertEquals("PAID",d.state(test));
  }
 }
 /** The seconds before the service reaches the bill: no charge is not a payment. */
 @Test void aServiceThatIsNotOnTheBillYetIsHeld(){
  ready();
  try(var d=new Desk()){
   UUID fresh=UUID.randomUUID();
   assertEquals("NOT_CHARGED",d.state(fresh));
   assertEquals("payment_price_missing",assertThrows(WorkflowViolation.class,()->d.basis(fresh)).getMessage());
   d.later(-1,1);
   assertEquals("PAYS_LATER",d.basis(fresh));
  }
 }
 @Test void whatWasOrderedDuringTheEmergencyIsGivenAfterItAndNewOrdersArePaidFirst(){
  ready();
  try(var d=new Desk()){
   d.later(-10,-2);
   UUID before=d.service("PROCEDURE",5),after=d.service("PROCEDURE",1);
   assertEquals("PAYS_LATER",d.basis(before));
   assertEquals(Boolean.TRUE,d.item("PROCEDURE",before).get("paysLater"));
   assertFalse(d.item("PROCEDURE",after).containsKey("paysLater"));
   assertThrows(WorkflowViolation.class,()->d.basis(after));
  }
 }
 /** A patient given a bed a moment ago, or a clinical database that does not answer: billing says that it does not know, and nobody is refused. */
 @Test void billingNeverRefusesWhenItCannotAskWhoIsAnEmergency(){
  ready();
  try(var d=new Desk()){
   UUID operation=d.service("PROCEDURE",0);d.answers(false);
   assertEquals("BILLING_SILENT",d.basis(operation));
   var said=d.pay.states(d.m03,"PROCEDURE",List.of(operation),List.of(d.patient));
   assertEquals(false,said.get("paysLaterKnown"));
   assertEquals("NOT_PAID",d.item("PROCEDURE",operation).get("paymentState"),"the money side still holds the laboratory and the scan");
   d.pay.scope=()->null;
   assertEquals("BILLING_SILENT",d.basis(operation));
  }
 }
 @Test void anInsuredPatientWhosePartIsPaidIsNotHeldByAnotherService(){
  ready();
  try(var d=new Desk()){
   var f=d.f;f.openShift(f.cashierA,0);
   UUID test=d.service("LAB_TEST",0),bill=d.bill();
   f.billing.allocatePayerShare(f.c(f.payer),bill,"PAYER-1","CLAIM-1",400,"a1");
   assertEquals("NOT_PAID",d.state(test),"the patient's own part is still open");
   f.pay(f.cashierA,bill,"CASH",100,"k1","receivedMinor",100);
   UUID other=d.service("LAB_TEST",0);
   assertEquals("INSURED",d.state(test));
   assertNotEquals("INSURED",d.state(other),"the later service is judged on its own");
  }
 }
 @Test void aBillClosedByACreditAloneIsNotPaid(){
  ready();
  try(var d=new Desk()){
   var f=d.f;f.openShift(f.cashierA,0);
   UUID test=d.service("LAB_TEST",0),bill=d.bill();
   UUID payment=f.id(f.pay(f.cashierA,bill,"CASH",500,"k2","receivedMinor",500),"paymentId");
   assertEquals("PAID",d.state(test));
   UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",500,"reason","SERVICE_NOT_GIVEN")),"refundId");
   f.cashier.decideRefund(f.c(f.supervisor),refund,f.m("decision","APPROVE"));
   f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","drawer"));
   if(!"SETTLED".equals(f.invoice(bill).get("status")))f.billing.creditNote(f.c(f.issuer),bill,f.m("amountMinor",500,"reason","service not given"));
   assertEquals("SETTLED",f.invoice(bill).get("status"));
   assertEquals("NOT_PAID",d.state(test));
  }
 }

 /** The Accept panel of the laboratory and the list of samples say the same. */
 @Test void theLaboratoryAddressFollowsTheOneRule(){
  ready();
  try(var d=new Desk()){
   var lab=d.f.actor("m19:lab_price_read");
   assertEquals("NOT_CAPTURED",d.pay.labTest(lab,UUID.randomUUID()).get("paymentState"));
   UUID test=d.service("LAB_TEST",0);assertEquals("UNPAID",d.pay.labTest(lab,test).get("paymentState"));
   UUID bill=d.bill();
   // A share without a claim is only a promise: it settles nothing, here as at the cashier (PaymentClearancePgTest).
   var bare=d.f.billing.allocatePayerShare(d.f.c(d.f.payer),bill,"SYN-PAYER",null,500,"bk-"+UUID.randomUUID());
   assertEquals("NOT_PAID",d.state(test));assertEquals("UNPAID",d.pay.labTest(lab,test).get("paymentState"));
   d.f.billing.releasePayerShare(d.f.c(d.f.payer),bare.allocationId(),"no claim");
   d.f.billing.allocatePayerShare(d.f.c(d.f.payer),bill,"SYN-PAYER","CLAIM-1",500,"bk-"+UUID.randomUUID());
   assertEquals("INSURED",d.state(test));assertEquals("INSURED",d.pay.labTest(lab,test).get("paymentState"),"covered in full by the insurer: not unpaid");
   assertEquals("capability_denied",assertThrows(RuntimeException.class,()->d.pay.labTest(d.f.actor("m19:cashier"),test)).getMessage());
  }
 }
}
