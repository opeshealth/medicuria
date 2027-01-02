package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/** The bill of a pharmacy counter sale (V1900), on real PostgreSQL. Synthetic fixtures from {@link BillingPgTest.Fx}. */
final class CounterSalePgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static BillingException code(String expected,org.junit.jupiter.api.function.Executable e){
  BillingException x=assertThrows(BillingException.class,e);assertEquals(expected,x.getMessage());return x;
 }
 /** Refused by the database itself. */
 private static void fenced(String expected,org.junit.jupiter.api.function.Executable e){
  StringBuilder s=new StringBuilder();
  for(Throwable t=assertThrows(Exception.class,e);t!=null;t=t.getCause())s.append(t.getMessage()).append(' ');
  assertTrue(s.toString().contains(expected),s.toString());
 }

 /** MED-1 costs 1000 + 10% tax, MED-2 costs 500. The sale of the tests: 2 x MED-1 (2200) and 3 x MED-2 (1500), 3700 in all. */
 private final class Shop {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ChargeCaptureService capture=new ChargeCaptureService(f.core,f.billing);
  final CounterSaleService sales=new CounterSaleService(f.core,f.billing,capture);
  final OperationWorkflow.Actor seller=f.actor("m19:counter_sale");
  Shop(){
   f.cfg("service-tariffs",f.m("sourceKind","DISPENSE","sourceCode","MED-1","chargeCode","CC1"));
   f.cfg("service-tariffs",f.m("sourceKind","DISPENSE","sourceCode","MED-2","chargeCode","CC2"));
  }
  Map<String,Object> line(int no,String code,Object quantity){return f.m("lineNo",no,"productCode",code,"description","Synthetic "+code,"quantity",quantity);}
  Map<String,Object> body(UUID sale,String name){return f.m("saleId",sale.toString(),"customerName",name,"customerPhone","000-TEST","lines",List.of(line(1,"MED-1",2),line(2,"MED-2","3.0000")));}
  Map<String,Object> sell(UUID sale,String name){return sales.create(new Cmd(seller,sale),body(sale,name));}
  Map<String,Object> cancel(OperationWorkflow.Actor who,UUID sale){return sales.cancel(f.c(who),sale,f.m("reason","Customer left"));}
  String state(UUID sale){return (String)sales.read(seller,sale).get("state");}
  UUID invoice(UUID sale){return UUID.fromString((String)sales.read(seller,sale).get("invoiceId"));}
  UUID account(UUID sale){return host.admin().queryForObject("SELECT account_id FROM medicuria_operations.m19_accounts WHERE facility_id=? AND patient_ref=?",UUID.class,f.fac,sale);}
  void text(String key,String value){host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19',?,to_jsonb(?::text),?)",f.cell,f.fac,key,value,UUID.randomUUID());}
  void refund(UUID payment,long amount,boolean correct){
   UUID r=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",amount,"reason","Returned","correctBill",correct)),"refundId");
   f.cashier.decideRefund(f.c(f.supervisor),r,f.m("decision","APPROVE"));f.cashier.settleRefund(f.c(f.cashierA),r,f.m("settlementRef","SLIP-1"));
  }
 }

 @Test void aSaleIsBilledOnceAtTheListedPrice(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();
  var bill=s.sell(sale,"Test Customer");
  assertEquals("NOT_PAID",bill.get("state"));assertEquals(3700L,bill.get("totalMinor"));assertEquals("XTS",bill.get("currency"));assertNotNull(bill.get("invoiceNumber"));
  @SuppressWarnings("unchecked") var lines=(List<Map<String,Object>>)bill.get("lines");
  assertEquals(List.of(1,2),lines.stream().map(l->l.get("lineNo")).toList());
  assertEquals(List.of(1000L,500L),lines.stream().map(l->l.get("unitPriceMinor")).toList());
  assertEquals(List.of(2200L,1500L),lines.stream().map(l->l.get("totalMinor")).toList());
  assertEquals(bill,s.sell(sale,"Test Customer"),"a repeat answers the same bill");
  assertEquals(1,f.count("m19_invoices"));assertEquals(2,f.count("m19_charges"));
  code("idempotency_collision",()->s.sell(sale,"Another Customer"));
  code("idempotency_key_is_not_the_sale",()->s.sales.create(f.c(s.seller),s.body(sale,"Test Customer")));
  code("quantity_not_whole",()->{UUID x=UUID.randomUUID();s.sales.create(new Cmd(s.seller,x),f.m("saleId",x.toString(),"lines",List.of(s.line(1,"MED-1","1.5"))));});
  assertThrows(RuntimeException.class,()->s.sales.create(new Cmd(f.clerk,sale),s.body(sale,"Test Customer")),"the right m19:counter_sale is needed");
  f.balancedLedger();
 }
 @Test void everyMedicineWithoutAPriceIsNamedAndNothingIsWritten(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();
  f.cfg("service-tariffs",f.m("sourceKind","DISPENSE","sourceCode","FREE-1","chargeCode","CC0"));
  var refused=code("counter_sale_price_missing",()->s.sales.create(new Cmd(s.seller,sale),f.m("saleId",sale.toString(),"lines",List.of(s.line(1,"NOPE-1",1),s.line(2,"MED-1",1),s.line(3,"FREE-1",1)))));
  assertEquals(422,refused.status());assertEquals(List.of("NOPE-1","FREE-1"),refused.details().get("productCodes"));
  var answer=new BillingErrors().billing(refused);
  assertEquals("counter_sale_price_missing",answer.getBody().get("error"));assertEquals(List.of("NOPE-1","FREE-1"),answer.getBody().get("productCodes"));
  assertEquals(0,f.count("m19_accounts"));
  assertEquals("NOT_PAID",s.sell(sale,null).get("state"),"the same sale may be sent again once it can be priced");
 }
 @Test void theHospitalCanRefuseCounterSales(){
  ready();var s=new Shop();UUID sale=UUID.randomUUID();var bill=s.sell(sale,null);
  s.f.setting("counter_sales_accepted",0);
  code("counter_sales_off",()->s.sell(UUID.randomUUID(),null));
  assertEquals(bill,s.sell(sale,null),"a bill already made is still answered");
  assertEquals("CANCELLED",s.cancel(s.seller,sale).get("state"));
 }
 @Test void theCashierCollectsItAndTheShiftAndTheBooksBalance(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();s.sell(sale,"Test Customer");UUID inv=s.invoice(sale);
  @SuppressWarnings("unchecked") var row=((List<Map<String,Object>>)s.capture.unpaid(f.cashierA,0,50).get("items")).getFirst();
  assertEquals("COUNTER_SALE",row.get("accountKind"));assertEquals("Test Customer",row.get("customerName"));assertEquals("Test Customer",row.get("patientName"));assertEquals("000-TEST",row.get("customerPhone"));
  UUID shift=f.openShift(f.cashierA,0);
  f.pay(f.cashierA,inv,"CASH",1000,"sale-part","receivedMinor",1000);
  assertEquals("PART_PAID",s.state(sale));
  code("counter_sale_paid",()->s.cancel(s.seller,sale));
  f.pay(f.cashierA,inv,"CASH",2700,"sale-rest","receivedMinor",3000);
  assertEquals("PAID",s.state(sale));
  code("counter_sale_paid",()->s.cancel(s.seller,sale));
  assertTrue(f.cashier.payments(f.cashierA,null,null,false).stream().allMatch(p->"COUNTER_SALE".equals(p.get("accountKind"))&&"Test Customer".equals(p.get("customerName"))));
  assertEquals("CLOSED",f.cashier.closeShift(f.c(f.cashierA),shift,f.m("countedCashMinor",3700)).get("status"));
  f.balancedLedger();
 }
 @Test void anUncheckedTransferIsNotPaidWhereTheHospitalAsksForTheCheck(){
  ready();var s=new Shop();var f=s.f;f.setting("services_accept_unverified_transfer",0);UUID sale=UUID.randomUUID();s.sell(sale,null);f.openShift(f.cashierA,0);
  f.pay(f.cashierA,s.invoice(sale),"BANK",3700,"sale-transfer","externalRef","TRANSFER-TEST-1");
  assertEquals("NOT_PAID",s.state(sale));
  code("counter_sale_paid",()->s.cancel(s.seller,sale));
 }
 @Test void anUnpaidSaleIsCancelledByAPickedJobAndLeavesTheQueue(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();s.sell(sale,null);
  code("not_picked:counter_sale_cancel_by",()->s.cancel(f.cashierA,sale));
  assertEquals("CANCELLED",s.cancel(s.seller,sale).get("state"));
  assertEquals("CANCELLED",s.cancel(s.seller,sale).get("state"),"a repeat answers the cancelled bill");
  assertEquals("CANCELLED",s.sell(sale,null).get("state"),"the sale is not billed a second time");
  assertEquals(0,((List<?>)s.capture.unpaid(f.cashierA,0,50).get("items")).size());
  assertEquals(2L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_charges WHERE facility_id=? AND status='REVERSED'",Long.class,f.fac));
  assertEquals("CLOSED",host.admin().queryForObject("SELECT status FROM medicuria_operations.m19_accounts WHERE facility_id=?",String.class,f.fac));
  s.text("counter_sale_cancel_by","CASHIER");UUID second=UUID.randomUUID();s.sell(second,null);
  code("not_picked:counter_sale_cancel_by",()->s.cancel(s.seller,second));
  assertEquals("CANCELLED",s.cancel(f.cashierA,second).get("state"));
  code("not_found",()->s.cancel(s.seller,UUID.randomUUID()));
  f.balancedLedger();
 }
 /** The requests a hospital asks for other invoices are not asked for an unpaid sale: its own pick decides, in the service and in the database. */
 @Test void theRequestsOfOtherInvoicesDoNotHoldACounterSale(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();s.sell(sale,null);UUID patients=f.issuedInvoice();
  for(String key:List.of("invoice_cancellation_needs_request","charge_reversal_needs_second_person","credit_note_needs_second_person"))f.setting(key,1);
  assertEquals("CANCELLED",s.cancel(s.seller,sale).get("state"));
  fenced("m19_needs_second_person",()->f.billing.cancelInvoice(f.c(f.issuer),patients,f.m("reason","Still asked for a patient")));
 }
 /** counter_sale_cancel_second_person 1: one picked person asks, another decides; the setting of the other invoices does not lift it. */
 @Test void whereTheHospitalWantsTwoPeopleASaleIsCancelledByRequestAndDecision(){
  ready();var s=new Shop();var f=s.f;f.setting("counter_sale_cancel_second_person",1);f.setting("invoice_cancellation_needs_second_person",0);f.setting("charge_reversal_needs_second_person",1);
  UUID sale=UUID.randomUUID();s.sell(sale,null);UUID inv=s.invoice(sale);
  code("counter_sale_cancel_needs_second_person",()->s.cancel(s.seller,sale));
  var direct=f.actor("m19:cancel_invoice","m19:counter_sale");
  code("counter_sale_cancel_needs_second_person",()->f.billing.cancelInvoice(f.c(direct),inv,f.m("reason","Direct")));
  assertThrows(RuntimeException.class,()->f.billing.requestCancellation(f.c(s.seller),f.issuedInvoice(),f.m("reason","Not a sale")),"the counter asks for its own sales only");
  code("not_picked:counter_sale_cancel_by",()->f.billing.requestCancellation(f.c(f.cashierA),inv,f.m("reason","Not picked")));
  var both=f.actor("m19:counter_sale","m19:refund_approve","m19:read");
  UUID request=f.id(f.billing.requestCancellation(f.c(both),inv,f.m("reason","Customer left")),"requestId");
  assertEquals("NOT_PAID",s.state(sale),"asked, not cancelled");assertEquals(true,s.sales.read(s.seller,sale).get("cancellationAsked"));
  assertEquals(false,f.billing.cancellationRequests(both,"REQUESTED").getFirst().get("ownDecisionAllowed"));
  code("maker_checker_violation",()->f.billing.decideCancellation(f.c(both),request,f.m("decision","APPROVE")));
  f.billing.decideCancellation(f.c(f.supervisor),request,f.m("decision","APPROVE"));
  assertEquals("CANCELLED",s.state(sale));assertEquals("CANCELLED",s.cancel(s.seller,sale).get("state"));assertEquals(false,s.sales.read(s.seller,sale).get("cancellationAsked"));
  assertTrue(((List<?>)s.capture.unpaid(f.cashierA,0,50).get("items")).stream().noneMatch(x->inv.toString().equals(String.valueOf(((Map<?,?>)x).get("invoiceId")))),"the cancelled sale no longer waits for payment");
  // Money that came and was given back: the decision takes the rest off the bill.
  f.openShift(f.cashierA,0);UUID back=UUID.randomUUID();s.sell(back,null);
  s.refund(f.id(f.pay(f.cashierA,s.invoice(back),"CASH",3700,"two-people","receivedMinor",3700),"paymentId"),3700,false);
  code("counter_sale_cancel_needs_second_person",()->s.cancel(s.seller,back));
  UUID second=f.id(f.billing.requestCancellation(f.c(s.seller),s.invoice(back),f.m("reason","Returned")),"requestId");
  f.billing.decideCancellation(f.c(f.supervisor),second,f.m("decision","APPROVE"));
  assertEquals("CANCELLED",s.state(back));
  f.balancedLedger();
 }
 /** The database reads the setting itself: one writer cannot cancel a sale alone, whatever the row says; with 0 it stamps that one person may. */
 @Test void theDatabaseStampsWhoMayCancelASale(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();s.sell(sale,null);UUID inv=s.invoice(sale);
  f.setting("counter_sale_cancel_second_person",1);
  fenced("m19_counter_sale_cancel_needs_second_person",()->host.admin().execute((org.springframework.jdbc.core.ConnectionCallback<Object>)con->{
   con.setAutoCommit(false);
   try(var free=con.prepareStatement("UPDATE medicuria_operations.m19_charges SET status='POSTED',invoice_id=NULL,version=version+1 WHERE invoice_id=?");
       var end=con.prepareStatement("UPDATE medicuria_operations.m19_invoices SET status='CANCELLED',cancelled_by=?,cancelled_at=clock_timestamp(),cancel_reason='alone',sale_cancel_alone=true,version=version+1 WHERE invoice_id=?")){
    free.setObject(1,inv);free.executeUpdate();end.setObject(1,UUID.randomUUID());end.setObject(2,inv);end.executeUpdate();con.commit();
   }catch(java.sql.SQLException e){con.rollback();throw e;}finally{con.setAutoCommit(true);}
   return null;
  }));
  assertEquals("NOT_PAID",s.state(sale));
  f.setting("counter_sale_cancel_second_person",0);
  assertEquals("CANCELLED",s.cancel(s.seller,sale).get("state"));
  assertEquals(Boolean.TRUE,host.admin().queryForObject("SELECT sale_cancel_alone FROM medicuria_operations.m19_invoices WHERE invoice_id=?",Boolean.class,inv));
 }
 @Test void moneyGivenBackEndsTheSale(){
  ready();var s=new Shop();var f=s.f;f.openShift(f.cashierA,0);
  UUID corrected=UUID.randomUUID();s.sell(corrected,null);
  s.refund(f.id(f.pay(f.cashierA,s.invoice(corrected),"CASH",3700,"back-1","receivedMinor",3700),"paymentId"),3700,true);
  assertEquals("CANCELLED",s.state(corrected));
  UUID plain=UUID.randomUUID();s.sell(plain,null);
  s.refund(f.id(f.pay(f.cashierA,s.invoice(plain),"CASH",3700,"back-2","receivedMinor",3700),"paymentId"),3700,false);
  assertEquals("NOT_PAID",s.state(plain));
  assertEquals("CANCELLED",s.cancel(s.seller,plain).get("state"));
  assertEquals(0,((List<?>)s.capture.unpaid(f.cashierA,0,50).get("items")).size());
  f.balancedLedger();
 }
 @Test void aReductionNeedsTheHospitalsSetting(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();s.sell(sale,null);UUID inv=s.invoice(sale);
  fenced("m19_counter_sale_discount_off",()->f.billing.creditNote(f.c(f.issuer),inv,f.m("amountMinor",500,"reason","Friend")));
  f.setting("counter_sale_discounts_allowed",1);
  f.billing.creditNote(f.c(f.issuer),inv,f.m("amountMinor",500,"reason","Agreed"));
  f.setting("counter_sale_discounts_allowed",0);
  assertEquals("CANCELLED",s.cancel(s.seller,sale).get("state"),"the rest is taken off when the sale is cancelled");
  f.balancedLedger();
 }
 @Test void itIsNeverAPatientsDebtAndNoNameIsAsked(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();s.sell(sale,null);UUID patient=f.account();
  assertEquals(1,((List<?>)s.capture.patientDebt(f.cashierA,false,0,50).get("items")).size(),"only the patient's account");
  assertFalse(s.capture.patientsNeedingNames(f.cell,f.fac,50).contains(sale));
  assertEquals("Counter sale / Vente au comptoir",host.admin().queryForObject("SELECT display_name FROM medicuria_operations.m19_patient_labels WHERE facility_id=? AND patient_ref=?",String.class,f.fac,sale));
  f.billing.invoiceDetail(f.clerk,s.invoice(sale));
  assertEquals(0L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_bill_reads WHERE facility_id=? AND patient_ref=?",Long.class,f.fac,sale));
  assertEquals("PATIENT",host.admin().queryForObject("SELECT account_kind FROM medicuria_operations.m19_accounts WHERE account_id=?",String.class,patient));
 }
 @Test void theDatabaseKeepsAPatientAndASaleApart(){
  ready();var s=new Shop();var f=s.f;UUID sale=UUID.randomUUID();s.sell(sale,null);UUID account=s.account(sale);
  fenced("m19_counter_sale_not_a_patient",()->f.billing.openAccount(f.c(f.clerk),f.m("patientRef",sale.toString(),"currency","XTS")));
  fenced("m19_counter_sale_lines_fixed",()->f.billing.capture(f.c(f.clerk),f.m("accountId",account.toString(),"chargeCode","CC1","quantity",1,"sourceKind","COUNTER_SALE","sourceRef","extra")));
  fenced("m19_counter_sale_lines_fixed",()->f.billing.capture(f.c(f.clerk),f.m("accountId",f.account().toString(),"chargeCode","CC1","quantity",1,"sourceKind","COUNTER_SALE","sourceRef","extra")));
  fenced("m19_account_kind_frozen",()->host.admin().update("UPDATE medicuria_operations.m19_accounts SET customer_name='Changed' WHERE account_id=?",account));
  UUID patient=UUID.randomUUID();f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"currency","XTS"));
  fenced("m19_counter_sale_id_in_use",()->s.sell(patient,null));
 }
 /** One question for a page of sales: the same answer as one by one, in the order asked, without the unknown ones and those of another hospital. */
 @Test @SuppressWarnings("unchecked") void aPageOfSalesIsReadInOneQuestion(){
  ready();var s=new Shop();var f=s.f;var other=new Shop();
  UUID waiting=UUID.randomUUID(),cancelled=UUID.randomUUID(),paid=UUID.randomUUID(),foreign=UUID.randomUUID();
  s.sell(waiting,"Test Customer");s.sell(cancelled,null);s.sell(paid,null);other.sell(foreign,null);
  s.cancel(s.seller,cancelled);f.openShift(f.cashierA,0);f.pay(f.cashierA,s.invoice(paid),"CASH",3700,"page-1","receivedMinor",3700);
  var items=(List<Map<String,Object>>)s.sales.readMany(s.seller,paid+","+UUID.randomUUID()+", "+waiting+","+foreign+","+cancelled+","+paid).get("items");
  assertEquals(List.of(s.sales.read(s.seller,paid),s.sales.read(s.seller,waiting),s.sales.read(s.seller,cancelled)),items);
  assertEquals(List.of("PAID","NOT_PAID","CANCELLED"),items.stream().map(x->x.get("state")).toList());
  f.setting("services_accept_unverified_transfer",0);UUID transfer=UUID.randomUUID();s.sell(transfer,null);
  f.pay(f.cashierA,s.invoice(transfer),"BANK",3700,"page-2","externalRef","TRANSFER-TEST-2");
  items=(List<Map<String,Object>>)s.sales.readMany(s.seller,transfer+","+paid).get("items");
  assertEquals(List.of("NOT_PAID","PAID"),items.stream().map(x->x.get("state")).toList());
  assertEquals(List.of(),s.sales.readMany(s.seller,UUID.randomUUID().toString()).get("items"));
  assertThrows(RuntimeException.class,()->s.sales.readMany(f.clerk,paid.toString()),"the right m19:counter_sale is needed");
  for(String bad:Arrays.asList(null,""," ","not-an-id",paid+",",String.join(",",java.util.stream.Stream.generate(()->UUID.randomUUID().toString()).limit(101).toList())))code("invalid_ids",()->s.sales.readMany(s.seller,bad));
  assertEquals(List.of(),s.sales.readMany(s.seller,String.join(",",java.util.stream.Stream.generate(()->UUID.randomUUID().toString()).limit(100).toList())).get("items"));
 }
 /** Once a refund is approved the money belongs to the customer again: the pharmacy hands nothing over on it. */
 @Test void moneyPromisedBackNoLongerPaysTheMedicines(){
  ready();var s=new Shop();var f=s.f;f.openShift(f.cashierA,0);UUID sale=UUID.randomUUID();s.sell(sale,null);
  UUID payment=f.id(f.pay(f.cashierA,s.invoice(sale),"CASH",3700,"promised","receivedMinor",3700),"paymentId");
  UUID r=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",3700,"reason","Changed mind","correctBill",true)),"refundId");
  assertEquals("PAID",s.state(sale),"asked only");
  f.cashier.decideRefund(f.c(f.supervisor),r,f.m("decision","APPROVE"));
  assertEquals("PART_PAID",s.state(sale));
  f.cashier.settleRefund(f.c(f.cashierA),r,f.m("settlementRef","SLIP-2"));
  assertEquals("CANCELLED",s.state(sale));
 }
 /** A cashier and the counter at the same moment: either the money or the cancellation stands, never both. */
 @Test void aPaymentAndACancellationAtTheSameMomentNeverBothStand()throws Exception{
  ready();var s=new Shop();var f=s.f;f.openShift(f.cashierA,0);
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
   for(int i=0;i<8;i++){
    UUID sale=UUID.randomUUID();s.sell(sale,null);UUID inv=s.invoice(sale);String key="race-"+i;
    var go=new java.util.concurrent.CountDownLatch(1);
    var pay=pool.submit(()->{go.await();try{f.pay(f.cashierA,inv,"CASH",3700,key,"receivedMinor",3700);return true;}catch(BillingException e){assertEquals("invoice_not_issued",e.getMessage());return false;}});
    var cancel=pool.submit(()->{go.await();try{s.cancel(s.seller,sale);return true;}catch(BillingException e){assertEquals("counter_sale_paid",e.getMessage());return false;}});
    go.countDown();
    boolean paid=pay.get(),cancelled=cancel.get();
    assertTrue(paid^cancelled);assertEquals(paid?"PAID":"CANCELLED",s.state(sale));
   }
  }
  f.balancedLedger();
 }
 /** The check of a paper names the customer, printed or not, and no patient. */
 @Test @SuppressWarnings("unchecked") void theCheckOfAPaperNamesTheCustomerAndNoPatient(){
  ready();var s=new Shop();var f=s.f;var print=new BillingPrintService(f.core,f.billing);var who=f.actor("m19:print","m19:read");
  UUID sale=UUID.randomUUID();Object number=s.sell(sale,"Test Customer").get("invoiceNumber");
  var unprinted=print.verify(who,"INV-"+number,null);
  String t=(String)print.createTemplate(f.c(f.maker),f.m("docCode","P10","locale","en","issuerName","Test Hospital","footerText","TEST")).get("templateId");print.approveTemplate(f.c(f.approver),UUID.fromString(t));
  assertTrue(((String)print.printInvoice(f.c(who),s.invoice(sale),"en").get("html")).contains("Test Customer"));
  var recent=((List<Map<String,Object>>)print.verify(who,null,null).get("recent")).getFirst();
  for(var v:List.of(unprinted,print.verify(who,"INV-"+number,null),recent)){
   assertEquals("FOUND",v.get("status"));assertEquals("COUNTER_SALE",v.get("accountKind"));assertEquals("Test Customer",v.get("customerName"));
   assertFalse(v.containsKey("patientRef"));assertFalse(v.containsKey("patientName"));assertFalse(v.containsKey("customerPhone"));
  }
 }
 @Test void anotherHospitalSeesNothing(){
  ready();var s=new Shop();var other=new Shop();UUID sale=UUID.randomUUID();s.sell(sale,"Test Customer");
  code("not_found",()->other.sales.read(other.seller,sale));
  code("not_found",()->other.cancel(other.seller,sale));
  assertEquals("NOT_PAID",s.state(sale));
  assertTrue(other.f.billing.invoices(other.f.clerk,null,50).isEmpty());
 }
}
