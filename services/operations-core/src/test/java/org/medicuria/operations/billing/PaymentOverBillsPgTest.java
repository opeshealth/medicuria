package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/**
 * One payment of a patient over several bills (V1860), on real PostgreSQL: one transaction, one payment per bill under one group, one receipt, a
 * repeat that takes nothing again, a part payment that fills the bills in order, and the refusals that take nothing. Synthetic fixtures only.
 */
final class PaymentOverBillsPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(BillingException.class,e).getMessage());}
 /** An issued bill of 2200 (CC1 x2 with tax) of this patient; each bill is a visit of its own, as the laboratory, the pharmacy and the consultation are. */
 private UUID bill(BillingPgTest.Fx f,UUID patient){
  UUID acct=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"encounterRef",UUID.randomUUID().toString(),"currency","XTS")),"accountId");
  f.postedCharge(acct,"CC1",2);
  UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv,f.m());return inv;
 }
 private Map<String,Object> body(BillingPgTest.Fx f,String key,String tender,long amount,List<UUID> bills,Object...extra){
  Map<String,Object> b=f.m("invoiceIds",bills.stream().map(UUID::toString).toList(),"tenderCode",tender,"amountMinor",amount,"businessKey",key);
  for(int i=0;i+1<extra.length;i+=2)b.put((String)extra[i],extra[i+1]);
  return b;
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> payments(Map<String,Object> group){return (List<Map<String,Object>>)group.get("payments");}
 private long paid(BillingPgTest.Fx f,UUID inv){return host.admin().queryForObject("SELECT paid_minor FROM medicuria_operations.m19_invoices WHERE cell_id=? AND invoice_id=?",Long.class,f.cell,inv);}

 @Test void oneCashPaymentSettlesThreeBillsWithOneGroupOneChangeAndAnEventPerBill(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);UUID patient=UUID.randomUUID();
  List<UUID> bills=List.of(bill(f,patient),bill(f,patient),bill(f,patient));
  long outboxBefore=host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE cell_id=? AND event_type='m19.payment.confirmed'",Long.class,f.cell);
  Map<String,Object> g=f.cashier.payBills(f.c(f.cashierA),body(f,"three-bills","CASH",6600,bills,"receivedMinor",10000));
  assertEquals(3,payments(g).size());assertEquals(6600L,((Number)g.get("amountMinor")).longValue());
  assertEquals(10000L,((Number)g.get("receivedMinor")).longValue());assertEquals(3400L,((Number)g.get("changeMinor")).longValue());
  assertEquals(0L,((Number)g.get("balanceAfterMinor")).longValue());
  // The number of the one receipt is the first receipt of the group.
  assertEquals(payments(g).getFirst().get("receiptNumber"),g.get("receiptNumber"));
  for(UUID inv:bills)assertEquals(2200L,paid(f,inv));
  assertEquals(1,f.count("m19_payment_groups"));assertEquals(3,f.count("m19_payments"));assertEquals(3,f.count("m19_receipts"));
  assertEquals(3L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_payments WHERE cell_id=? AND group_id=?::uuid AND status='CONFIRMED'",Long.class,f.cell,String.valueOf(g.get("groupId"))));
  // Each department is told about its own bill, exactly as for a payment of one bill.
  assertEquals(outboxBefore+3,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE cell_id=? AND event_type='m19.payment.confirmed'",Long.class,f.cell));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE cell_id=? AND entity_type='PAYMENT_GROUP' AND action='TAKEN'",Integer.class,f.cell));
  // The change of the whole payment stands once: the drawer counts what was applied, and the receipts' change adds up to 3400.
  assertEquals(3400L,host.admin().queryForObject("SELECT sum(change_minor) FROM medicuria_operations.m19_receipts WHERE cell_id=?",Long.class,f.cell));
  // One journal per posted charge (three bills) and one per payment.
  assertEquals(6,f.count("m19_journals"));f.balancedLedger();
 }

 @Test void aRepeatTakesNothingAgainAndTheSameKeyWithAnotherRequestIsRefused(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);UUID patient=UUID.randomUUID();
  List<UUID> bills=List.of(bill(f,patient),bill(f,patient));
  Map<String,Object> first=f.cashier.payBills(f.c(f.cashierA),body(f,"repeat","CASH",4400,bills,"receivedMinor",4400));
  Map<String,Object> again=f.cashier.payBills(f.c(f.cashierA),body(f,"repeat","CASH",4400,bills,"receivedMinor",4400));
  assertEquals(first.get("groupId"),again.get("groupId"));assertEquals(first.get("receiptNumber"),again.get("receiptNumber"));
  assertEquals(2,f.count("m19_payments"));assertEquals(1,f.count("m19_payment_groups"));assertEquals(4,f.count("m19_journals"));
  code("idempotency_collision",()->f.cashier.payBills(f.c(f.cashierA),body(f,"repeat","CASH",4000,bills,"receivedMinor",4400)));
 }

 @Test void aPartPaymentFillsTheBillsInOrderAndLeavesTheRestOpen(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);UUID patient=UUID.randomUUID();
  UUID a=bill(f,patient),b=bill(f,patient),c=bill(f,patient);
  Map<String,Object> g=f.cashier.payBills(f.c(f.cashierA),body(f,"part","CASH",3000,List.of(a,b,c),"receivedMinor",3000));
  assertEquals(2,payments(g).size());assertEquals(2200L,paid(f,a));assertEquals(800L,paid(f,b));assertEquals(0L,paid(f,c));
  assertEquals(1400L,((Number)g.get("balanceAfterMinor")).longValue());   // what the reached bills still owe; the third bill was not touched
  // The rest is taken later as a payment of its own, on one bill or on several.
  Map<String,Object> rest=f.cashier.payBills(f.c(f.cashierA),body(f,"part-2","CASH",3600,List.of(b,c),"receivedMinor",4000));
  assertEquals(2200L,paid(f,b));assertEquals(2200L,paid(f,c));assertEquals(400L,((Number)rest.get("changeMinor")).longValue());f.balancedLedger();
 }

 @Test void oneTransactionNumberPaysTheWholeGroupAndIsRefusedElsewhere(){
  ready();var f=host.new Fx(false).configured();UUID patient=UUID.randomUUID();
  List<UUID> bills=List.of(bill(f,patient),bill(f,patient));
  Map<String,Object> g=f.cashier.payBills(f.c(f.cashierA),body(f,"bank","BANK",4400,bills,"externalRef","GRP-REF-1"));
  assertEquals(2,payments(g).size());assertNull(g.get("receivedMinor"));
  assertEquals(2L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_payments WHERE cell_id=? AND external_ref='GRP-REF-1'",Long.class,f.cell));
  // The same number on another payment, alone or over several bills, is refused as before (V1320).
  UUID other=bill(f,UUID.randomUUID());
  code("external_ref_reused",()->f.pay(f.cashierA,other,"BANK",2200,"bank-other","externalRef","grp-ref-1"));
  code("external_ref_reused",()->f.cashier.payBills(f.c(f.cashierA),body(f,"bank-2","BANK",2200,List.of(other),"externalRef","GRP-REF-1")));
  code("invalid_externalRef",()->f.cashier.payBills(f.c(f.cashierA),body(f,"bank-3","BANK",2200,List.of(other))));
 }

 @Test void nothingIsTakenWhenOnePartIsRefused(){
  ready();var f=host.new Fx(true).configured();f.openShift(f.cashierA,0);UUID patient=UUID.randomUUID();
  UUID a=bill(f,patient),b=bill(f,patient),stranger=bill(f,UUID.randomUUID());
  code("bills_of_several_patients",()->f.cashier.payBills(f.c(f.cashierA),body(f,"n-1","CASH",4400,List.of(a,stranger),"receivedMinor",4400)));
  code("amount_exceeds_balance",()->f.cashier.payBills(f.c(f.cashierA),body(f,"n-2","CASH",4401,List.of(a,b),"receivedMinor",5000)));
  code("invalid_receivedMinor",()->f.cashier.payBills(f.c(f.cashierA),body(f,"n-3","CASH",4400,List.of(a,b),"receivedMinor",4000)));
  code("invalid_invoiceIds",()->f.cashier.payBills(f.c(f.cashierA),body(f,"n-4","CASH",4400,List.of(a,a),"receivedMinor",4400)));
  // A way of paying confirmed by an operator's own system is taken bill by bill.
  code("tender_taken_bill_by_bill",()->f.cashier.payBills(f.c(f.cashierA),body(f,"n-5","CARDX",4400,List.of(a,b),"externalRef","X")));
  // A bill paid in the meantime: the whole payment is refused, the other bill is not touched.
  f.pay(f.cashierA,b,"CASH",2200,"n-single","receivedMinor",2200);
  code("invoice_not_issued",()->f.cashier.payBills(f.c(f.cashierA),body(f,"n-6","CASH",4400,List.of(a,b),"receivedMinor",4400)));
  assertEquals(0L,paid(f,a));assertEquals(0,f.count("m19_payment_groups"));assertEquals(1,f.count("m19_payments"));
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->f.cashier.payBills(f.c(f.clerk),body(f,"n-7","CASH",2200,List.of(a),"receivedMinor",2200)));
 }

 @Test void theDatabaseRefusesAPaymentThatDoesNotBelongToItsGroup(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);UUID patient=UUID.randomUUID();
  UUID a=bill(f,patient),b=bill(f,patient),stranger=bill(f,UUID.randomUUID());
  Map<String,Object> g=f.cashier.payBills(f.c(f.cashierA),body(f,"db","CASH",4400,List.of(a,b),"receivedMinor",4400));
  UUID group=f.id(g,"groupId");
  // A group is whole when its transaction ends: no payment joins it later, for this patient or another, and the group itself is never changed.
  assertThrows(Exception.class,()->f.core.scoped(f.cashierA,()->f.core.jdbc.update("INSERT INTO medicuria_operations.m19_payments(cell_id,facility_id,payment_id,invoice_id,tender_code,amount_minor,currency,business_key,status,created_by,group_id) VALUES(?,?,?,?,'CASH',1,'XTS','db-late','INITIATED',?,?)",
   f.cell,f.fac,UUID.randomUUID(),stranger,f.cashierA.actor(),group)));
  assertThrows(Exception.class,()->f.core.scoped(f.cashierA,()->f.core.jdbc.update("UPDATE medicuria_operations.m19_payment_groups SET amount_minor=1 WHERE group_id=?",group)));
  // A group without its payments does not survive its transaction.
  assertThrows(Exception.class,()->f.core.scoped(f.cashierA,()->f.core.jdbc.update("INSERT INTO medicuria_operations.m19_payment_groups(cell_id,facility_id,group_id,business_key,request_hash,patient_ref,currency,tender_code,amount_minor,bill_count,created_by) VALUES(?,?,?,'db-empty',repeat('0',64),?,'XTS','CASH',100,1,?)",
   f.cell,f.fac,UUID.randomUUID(),patient,f.cashierA.actor())));
  assertEquals(1,f.count("m19_payment_groups"));assertEquals(2,f.count("m19_payments"));
 }

 @Test void oneReceiptPrintsEveryBillAndAReprintFromAnyBillIsACopyOfIt(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);UUID patient=UUID.randomUUID();
  List<UUID> bills=List.of(bill(f,patient),bill(f,patient));
  Map<String,Object> g=f.cashier.payBills(f.c(f.cashierA),body(f,"print","CASH",4400,bills,"receivedMinor",5000));
  var print=new BillingPrintService(f.core,f.billing);
  UUID first=f.id(payments(g).get(0),"paymentId"),second=f.id(payments(g).get(1),"paymentId");
  Map<String,Object> d=print.printReceipt(f.c(f.cashierA),first,"en");
  String html=String.valueOf(d.get("html"));
  assertEquals(1,d.get("copyNo"));
  assertTrue(html.contains("RC-"+g.get("receiptNumber")));assertTrue(html.contains("RC-"+payments(g).get(1).get("receiptNumber")));
  // Asked from the second bill of the group, it is the same paper: copy 2 of the one receipt, never a receipt of that bill alone.
  Map<String,Object> copy=print.printReceipt(f.c(f.cashierA),second,"en");
  assertEquals(2,copy.get("copyNo"));assertTrue(String.valueOf(copy.get("html")).contains("RC-"+g.get("receiptNumber")));
  assertEquals(2L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND doc_code='P11' AND source_id=?",Long.class,f.cell,first));
 }
}
