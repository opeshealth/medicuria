package org.medicuria.operations.billing;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M19 printables DOC-M19-03, -04, -05, -06, -08, -09 on real PostgreSQL (restricted runtime role, FORCE RLS).
 * Every currency, code, price, tender and template text below is a SYNTHETIC test fixture created through maker-checker.
 */
final class BillingPrintRemainingPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private BillingPgTest.Fx fx(){return host.new Fx(false).configured();}
 private BillingPrintService svc(BillingPgTest.Fx f){return new BillingPrintService(f.core,f.billing);}
 private OperationWorkflow.Actor printer(BillingPgTest.Fx f){return f.actor("m19:print","m19:read");}
 private static BillingException code(String expected,org.junit.jupiter.api.function.Executable e){
  BillingException x=assertThrows(BillingException.class,e);
  assertTrue(x.getMessage().startsWith(expected),"expected "+expected+" got "+x.getMessage());return x;
 }
 private String template(BillingPgTest.Fx f,BillingPrintService s,String doc,String loc,String issuer){
  Map<String,Object> body=f.m("docCode",doc,"locale",loc,"issuerName",issuer,"footerText","TEST FOOTER "+doc,"legalNoticeText","TEST NOTICE");
  String id=(String)s.createTemplate(f.c(f.maker),body).get("templateId");
  s.approveTemplate(f.c(f.approver),UUID.fromString(id));
  return id;
 }
 @SuppressWarnings("unchecked") private Map<String,Object> snap(BillingPrintService s,OperationWorkflow.Actor p,Map<String,Object> doc){
  return (Map<String,Object>)s.document(p,UUID.fromString((String)doc.get("documentId"))).get("snapshot");
 }
 private UUID cashRefund(BillingPgTest.Fx f,UUID inv,long amount,String businessKey){
  f.openShift(f.cashierA,0);
  UUID payId=f.id(f.pay(f.cashierA,inv,"CASH",2200,businessKey,"receivedMinor",2200),"paymentId");
  return f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",amount,"reason","synthetic overcharge")),"refundId");
 }

 @Test void nothingPrintsWithoutAnApprovedTemplateAndTheClosedVocabularyIsEnforcedByTheDatabase(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  UUID inv=f.issuedInvoice();UUID shift=f.openShift(f.cashierA,0);
  f.pay(f.cashierA,inv,"CASH",2200,"N-1","receivedMinor",2200);
  f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",2200));
  UUID acct=f.account();f.postedCharge(acct,"CC1",1);
  UUID partInv=f.issuedInvoice();UUID partPay=f.id(f.pay(f.cashierA,partInv,"BANK",1000,"N-2","externalRef","tr-1"),"paymentId");
  UUID refund=cashRefund(f,f.issuedInvoice(),500,"N-3");
  assertEquals(0,f.count("m19_print_templates"));
  code("print_template_not_configured:DOC-M19-03:en",()->s.printShift(f.c(p),shift,"en"));
  code("print_template_not_configured:DOC-M19-04:en",()->s.printChargeRequest(f.c(p),acct,"en"));
  code("print_template_not_configured:DOC-M19-05:en",()->s.printAdvanceAcknowledgment(f.c(p),partPay,"en"));
  f.cashier.decideRefund(f.c(f.supervisor),refund,f.m("decision","APPROVE","note","ok"));
  f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","payout-1"));
  code("print_template_not_configured:DOC-M19-06:en",()->s.printCreditNote(f.c(p),refund,"en"));
  code("print_template_not_configured:DOC-M19-08:en",()->s.printCashAuthorization(f.c(p),refund,"en"));
  Instant now=Instant.now();
  code("print_template_not_configured:DOC-M19-09:en",()->s.printDailyReport(f.c(p),now.minus(1,ChronoUnit.DAYS),now.plusSeconds(60),"en"));
  assertEquals(0,f.count("m19_print_documents"));
  // wrong grant
  var reader=f.actor("m19:read");
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->s.printShift(f.c(reader),shift,"en"));
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->s.printDailyReport(f.c(reader),now.minusSeconds(60),now,"en"));
  // the template vocabulary admits the new codes and still refuses unknown ones
  for(String d:List.of("DOC-M19-03","DOC-M19-04","DOC-M19-05","DOC-M19-06","DOC-M19-08","DOC-M19-09"))assertNotNull(template(f,s,d,"en","Test Hospital").length());
  code("invalid_docCode",()->s.createTemplate(f.c(f.maker),f.m("docCode","DOC-M19-01","locale","en","issuerName","X")));
  // the database refuses a document whose code and source type do not belong together, and a digest that is not the SHA-256 of the HTML
  s.printShift(f.c(p),shift,"en");
  String ins="INSERT INTO medicuria_operations.m19_print_documents(cell_id,facility_id,document_id,doc_code,locale,source_type,source_id,copy_no,template_id,snapshot,body_html,content_digest,generated_by) "+
   "SELECT cell_id,facility_id,gen_random_uuid(),%s,locale,%s,gen_random_uuid(),1,template_id,snapshot,body_html,%s,generated_by FROM medicuria_operations.m19_print_documents WHERE facility_id=?";
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update(String.format(ins,"'DOC-M19-03'","'INVOICE'","content_digest"),f.fac));
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update(String.format(ins,"'DOC-M19-99'","'SHIFT'","content_digest"),f.fac));
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update(String.format(ins,"'DOC-M19-03'","'SHIFT'","repeat('a',64)"),f.fac));
  assertEquals(1,host.admin().update(String.format(ins,"'DOC-M19-03'","'SHIFT'","content_digest"),f.fac),"a correct digest is accepted");
 }

 @Test void shiftReconciliationPrintsOnlyAClosedShiftWithStoredFigures(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-03","en","Test Hospital");
  UUID inv=f.issuedInvoice();UUID shift=f.openShift(f.cashierA,500);
  f.pay(f.cashierA,inv,"CASH",2200,"S-1","receivedMinor",2200);
  code("shift_not_closed",()->s.printShift(f.c(p),shift,"en"));
  f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",2650,"varianceReason","synthetic short count"));
  var d=s.printShift(f.c(p),shift,"en");
  String html=(String)d.get("html");
  assertEquals(1,d.get("copyNo"));assertEquals(BillingCore.sha(html),d.get("contentDigest"));
  assertTrue(html.contains("27.00 XTS"),"expected cash 500+2200");assertTrue(html.contains("26.50 XTS")&&html.contains("-0.50 XTS"));
  assertTrue(html.contains("synthetic short count")&&html.contains("Cashier shift reconciliation")&&html.contains("TEST FOOTER DOC-M19-03"));
  var sn=snap(s,p,d);
  assertEquals(-50,((Number)sn.get("varianceMinor")).intValue());
  @SuppressWarnings("unchecked") List<Map<String,Object>> bt=(List<Map<String,Object>>)sn.get("paymentsByTender");
  assertEquals(1,bt.size());assertEquals("CASH",bt.getFirst().get("tender_code"));assertEquals(2200,((Number)bt.getFirst().get("total_minor")).intValue());
  assertEquals(2,s.printShift(f.c(p),shift,"en").get("copyNo"));
  code("not_found",()->s.printShift(f.c(p),UUID.randomUUID(),"en"));
 }
 /** A cash deposit is in the expected cash, so the paper names it: opening + payments + deposits = expected. */
 @Test void shiftReconciliationNamesTheCashDepositsOfTheDrawer(){
  ready();var f=fx();var s=svc(f);var p=printer(f);template(f,s,"DOC-M19-03","en","Test Hospital");
  f.cfg("ledger-accounts",f.m("code","A_DEP","name","Test deposits","accountType","LIABILITY","normalSide","CREDIT"));
  f.cfg("system-accounts",f.m("role","PATIENT_DEPOSITS","accountCode","A_DEP"));
  var folios=new FolioService(f.core,f.billing,new ChargeCaptureService(f.core,f.billing),(c,x)->java.util.Optional.of(java.time.ZoneOffset.UTC),
   ()->java.time.Instant.now().minus(java.time.Duration.ofDays(30)),java.time.Clock.systemUTC());
  UUID acct=f.account();UUID shift=f.openShift(f.cashierA,500);
  folios.collectDeposit(f.c(f.cashierA),acct,f.m("amountMinor",700,"tenderCode","CASH"));
  f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",1200));
  var d=s.printShift(f.c(p),shift,"en");
  assertEquals(700,((Number)snap(s,p,d).get("depositsMinor")).intValue());
  assertTrue(((String)d.get("html")).contains("Deposits")&&((String)d.get("html")).contains("7.00 XTS"));
 }

 @Test void chargeRequestListsOnlyOpenChargesAndADifferentSetIsADifferentOriginal(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-04","en","Test <Hospital>");
  UUID acct=f.account();
  code("no_open_charges",()->s.printChargeRequest(f.c(p),acct,"en"));
  f.postedCharge(acct,"CC1",2);
  var d1=s.printChargeRequest(f.c(p),acct,"en");
  assertEquals(1,d1.get("copyNo"));
  String html=(String)d1.get("html");
  assertTrue(html.contains("22.00 XTS")&&html.contains("Service charge request")&&html.contains("Test &lt;Hospital&gt;"));
  assertEquals(2,s.printChargeRequest(f.c(p),acct,"en").get("copyNo"),"same charge set again is a DUPLICATE");
  f.postedCharge(acct,"CC2",1);
  var d3=s.printChargeRequest(f.c(p),acct,"en");
  assertEquals(1,d3.get("copyNo"),"a different set of charges is a new original");assertEquals(false,d3.get("duplicate"));
  assertEquals(2700,((Number)snap(s,p,d3).get("totalMinor")).intValue(),"2200 (2000 net + 200 tax) + 500 untaxed");
  // once invoiced, the charges are no longer open
  UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");
  code("no_open_charges",()->s.printChargeRequest(f.c(p),acct,"en"));
  assertNotNull(inv);
 }

 @Test void advanceAcknowledgmentIsOnlyForAConfirmedPaymentThatLeavesABalance(){
  ready();var f=host.new Fx(true).configured();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-05","en","Test Hospital");
  UUID inv=f.issuedInvoice();
  UUID part=f.id(f.pay(f.cashierA,inv,"BANK",1000,"A-1","externalRef","transfer-9"),"paymentId");
  var d=s.printAdvanceAcknowledgment(f.c(p),part,"en");
  String html=(String)d.get("html");
  assertTrue(html.contains("10.00 XTS")&&html.contains("12.00 XTS")&&html.contains("transfer-9")&&html.contains("Advance payment acknowledgment"));
  assertEquals(2,s.printAdvanceAcknowledgment(f.c(p),part,"en").get("copyNo"));
  UUID full=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",2200,"A-2","externalRef","transfer-10"),"paymentId");
  code("payment_not_advance",()->s.printAdvanceAcknowledgment(f.c(p),full,"en"));
  f.gw.nextCharge=new PaymentGateway.Result(PaymentGateway.Outcome.TIMEOUT,null,null,"timeout");
  UUID unknown=f.id(f.pay(f.cashierA,f.issuedInvoice(),"CARDX",2200,"A-3","externalRef","slip"),"paymentId");
  code("payment_not_printable",()->s.printAdvanceAcknowledgment(f.c(p),unknown,"en"));
  code("not_found",()->s.printAdvanceAcknowledgment(f.c(p),UUID.randomUUID(),"en"));
  assertEquals(2,f.count("m19_print_documents"));
 }

 @Test void creditNoteNeedsASettledRefundAndCashAuthorizationNeedsAnIndependentApprovalOnACashTender(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-06","en","Test Hospital");template(f,s,"DOC-M19-08","en","Test Hospital");
  UUID rid=cashRefund(f,f.issuedInvoice(),700,"C-1");
  // requested only: neither document
  code("refund_not_printable",()->s.printCreditNote(f.c(p),rid,"en"));
  code("refund_not_printable",()->s.printCashAuthorization(f.c(p),rid,"en"));
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE","note","approved by supervisor"));
  // approved: the pay-out authorization exists, the credit note does not
  var auth=s.printCashAuthorization(f.c(p),rid,"en");
  String ah=(String)auth.get("html");
  assertTrue(ah.contains("Cash payment authorization")&&ah.contains("7.00 XTS")&&ah.contains("approved by supervisor")&&ah.contains(f.supervisor.actor().toString().substring(0,8))&&!ah.contains(f.supervisor.actor().toString()));
  code("refund_not_printable",()->s.printCreditNote(f.c(p),rid,"en"));
  f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","payout-77"));
  var cn=s.printCreditNote(f.c(p),rid,"en");
  String ch=(String)cn.get("html");
  assertTrue(ch.contains("Refund and credit note")&&ch.contains("payout-77")&&ch.contains("synthetic overcharge")&&ch.contains("7.00 XTS"));
  assertEquals(BillingCore.sha(ch),cn.get("contentDigest"));
  assertEquals(2,s.printCashAuthorization(f.c(p),rid,"en").get("copyNo"));
  // a refund of a non-cash tender is a credit note but never a cash authorization
  UUID bankPay=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",2200,"C-2","externalRef","tr-2"),"paymentId");
  UUID bankRefund=f.id(f.cashier.requestRefund(f.c(f.cashierA),bankPay,f.m("amountMinor",100,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),bankRefund,f.m("decision","APPROVE"));
  code("refund_not_cash",()->s.printCashAuthorization(f.c(p),bankRefund,"en"));
  // a rejected refund prints nothing
  UUID rej=f.id(f.cashier.requestRefund(f.c(f.cashierA),bankPay,f.m("amountMinor",50,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rej,f.m("decision","REJECT"));
  code("refund_not_printable",()->s.printCreditNote(f.c(p),rej,"en"));
  code("refund_not_printable",()->s.printCashAuthorization(f.c(p),rej,"en"));
  code("not_found",()->s.printCreditNote(f.c(p),UUID.randomUUID(),"en"));
 }

 @Test void dailyReportSumsStoredFiguresForTheStatedPeriodAndOnePeriodIsOneOriginal(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-09","en","Test Hospital");template(f,s,"DOC-M19-09","fr","Hôpital Test");
  Instant from=Instant.now().minus(1,ChronoUnit.HOURS),until=Instant.now().plus(1,ChronoUnit.HOURS);
  // an empty facility still reports (zero rows), and the period must be stated and ordered
  var empty=s.printDailyReport(f.c(p),from.minus(5,ChronoUnit.HOURS),from.minus(4,ChronoUnit.HOURS),"en");
  assertEquals(0,((List<?>)snap(s,p,empty).get("paymentsByTender")).size());
  code("invalid_period",()->s.printDailyReport(f.c(p),null,until,"en"));
  code("invalid_period",()->s.printDailyReport(f.c(p),until,from,"en"));
  code("invalid_period",()->s.printDailyReport(f.c(p),from,from,"en"));
  UUID shift=f.openShift(f.cashierA,0);
  UUID inv=f.issuedInvoice();
  f.pay(f.cashierA,inv,"CASH",2200,"D-1","receivedMinor",2200);
  f.pay(f.cashierA,f.issuedInvoice(),"BANK",1000,"D-2","externalRef","tr-d2");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",300,"D-3","externalRef","tr-d3"),"paymentId"),f.m("amountMinor",100,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","po-d"));
  var d=s.printDailyReport(f.c(p),from,until,"en");
  var sn=snap(s,p,d);
  @SuppressWarnings("unchecked") List<Map<String,Object>> net=(List<Map<String,Object>>)sn.get("netByCurrency");
  assertEquals(1,net.size());
  assertEquals(3500,((Number)net.getFirst().get("paidMinor")).intValue());assertEquals(100,((Number)net.getFirst().get("refundedMinor")).intValue());assertEquals(3400,((Number)net.getFirst().get("netMinor")).intValue());
  String html=(String)d.get("html");
  // The paper names the shift by the number the cashier screens show, no longer by the first 8 signs of its reference; neither form of the reference is printed.
  assertTrue(html.contains("34.00 XTS"));assertTrue(html.contains("Daily cashier report"));
  assertTrue(html.contains("SH-0001"),"the shift number is on the paper");assertFalse(html.contains(shift.toString().substring(0,8)),"the reference of the shift is not");
  assertEquals(1,d.get("copyNo"),"a different period than the empty one is a different original");
  assertEquals(2,s.printDailyReport(f.c(p),from,until,"en").get("copyNo"));
  assertTrue(((String)s.printDailyReport(f.c(p),from,until,"fr").get("html")).contains("Rapport journalier de caisse"));
  // a period that excludes everything reports nothing
  var none=s.printDailyReport(f.c(p),until.plusSeconds(3600),until.plusSeconds(7200),"en");
  assertEquals(0,((List<?>)snap(s,p,none).get("netByCurrency")).size());
  // another facility never sees these figures
  var other=host.new Fx(false).configured();var os=svc(other);
  template(other,os,"DOC-M19-09","en","Other Hospital");
  assertEquals(0,((List<?>)snap(os,printer(other),os.printDailyReport(other.c(printer(other)),from,until,"en")).get("paymentsByTender")).size());
 }

 @Test void sameIdempotencyKeyReplaysTheSameCopyForTheNewDocuments(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-03","en","Test Hospital");
  UUID shift=f.openShift(f.cashierA,0);f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",0));
  Cmd k=f.c(p);
  var a=s.printShift(k,shift,"en");
  assertEquals(a.get("documentId"),s.printShift(k,shift,"en").get("documentId"));
  assertEquals(1,f.count("m19_print_documents"));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE facility_id=? AND entity_type='PRINT_DOCUMENT' AND action='GENERATED'",Long.class,f.fac));
 }
}
