package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M19 printables admitted by V509 (DOC-M19-10 deposit receipt, -11 interim bill, -12 discharge receipt, -13 ledger trial balance, -14 expense
 * voucher) and the refund route that reuses DOC-M19-06, on real PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only;
 * templates are created and approved by two different test actors (maker-checker). Runs when MEDICURIA_OPS_PG_TEST=1.
 */
final class BillingPrintBillingDocsPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private BillingPgTest.Fx fx(){return host.new Fx(false).configured();}
 private BillingPrintService svc(BillingPgTest.Fx f){return new BillingPrintService(f.core,f.billing);}
 private OperationWorkflow.Actor printer(BillingPgTest.Fx f){return f.actor("m19:print","m19:read");}
 private static BillingException code(String expected,org.junit.jupiter.api.function.Executable e){
  BillingException x=assertThrows(BillingException.class,e);
  assertTrue(x.getMessage().startsWith(expected),"expected "+expected+" got "+x.getMessage());return x;
 }
 private void template(BillingPgTest.Fx f,BillingPrintService s,String doc){
  String id=(String)s.createTemplate(f.c(f.maker),f.m("docCode",doc,"locale","en","issuerName","Test Hospital","footerText","TEST FOOTER "+doc)).get("templateId");
  s.approveTemplate(f.c(f.approver),UUID.fromString(id));
 }
 private UUID accountOf(BillingPgTest.Fx f,UUID invoice){
  return host.admin().queryForObject("SELECT account_id FROM medicuria_operations.m19_invoices WHERE facility_id=? AND invoice_id=?",UUID.class,f.fac,invoice);
 }
 @SuppressWarnings("unchecked") private UUID deposit(BillingPgTest.Fx f,UUID acct){
  f.cfg("ledger-accounts",f.m("code","A_DEP","name","Test deposits","accountType","LIABILITY","normalSide","CREDIT"));
  f.cfg("system-accounts",f.m("role","PATIENT_DEPOSITS","accountCode","A_DEP"));
  var cashier=f.actor("m19:cashier","m19:read");f.openShift(cashier,0);
  var folios=new FolioService(f.core,f.billing,new ChargeCaptureService(f.core,f.billing),(c,x)->Optional.of(java.time.ZoneId.of("UTC")),java.time.Instant::now,java.time.Clock.systemUTC());
  var dep=(Map<String,Object>)folios.collectDeposit(f.c(cashier),acct,f.m("amountMinor",300,"tenderCode","CASH","note","Test deposit")).get("deposit");
  return UUID.fromString(String.valueOf(dep.get("depositId")));
 }

 @Test void noNewDocumentPrintsWithoutAnApprovedTemplateOrTheGrant(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  UUID acct=f.account();f.postedCharge(acct,"CC1",1);
  UUID dep=deposit(f,acct);
  code("print_template_not_configured:DOC-M19-10:en",()->s.printDepositReceipt(f.c(p),dep,"en"));
  code("print_template_not_configured:DOC-M19-11:en",()->s.printPreviewSummary(f.c(p),acct,"en"));
  code("print_template_not_configured:DOC-M19-13:en",()->s.printLedgerReport(f.c(p),"trial","en"));
  assertEquals(0,f.count("m19_print_documents"));
  var reader=f.actor("m19:read");
  assertThrows(WorkflowViolation.class,()->s.printDepositReceipt(f.c(reader),dep,"en"));
  assertThrows(WorkflowViolation.class,()->s.printPreviewSummary(f.c(reader),acct,"en"));
  assertThrows(WorkflowViolation.class,()->s.printDischargeReceipt(f.c(reader),acct,"en"));
  assertThrows(WorkflowViolation.class,()->s.printLedgerReport(f.c(reader),"trial","en"));
  assertThrows(WorkflowViolation.class,()->s.printExpenseVoucher(f.c(reader),UUID.randomUUID(),"en"));
  // a draft template is not approved and still prints nothing
  s.createTemplate(f.c(f.maker),f.m("docCode","DOC-M19-10","locale","en","issuerName","Draft only"));
  code("print_template_not_configured:DOC-M19-10:en",()->s.printDepositReceipt(f.c(p),dep,"en"));
  for(String d:List.of("DOC-M19-10","DOC-M19-11","DOC-M19-12","DOC-M19-13","DOC-M19-14"))
   assertNotNull(s.createTemplate(f.c(f.maker),f.m("docCode",d,"locale","fr","issuerName","Hôpital Test")).get("templateId"));
  // DOC-M19-15..30 joined the catalogue (V515 drawn documents); a code outside it is still refused
  code("invalid_docCode",()->s.createTemplate(f.c(f.maker),f.m("docCode","DOC-M19-99","locale","en","issuerName","X")));
 }

 @Test void depositReceiptPrintsAStoredDepositAndRefusesOtherIdsAndOtherFacilities(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-10");template(f,s,"DOC-M19-06");
  UUID acct=f.account();UUID dep=deposit(f,acct);
  var d=s.printDepositReceipt(f.c(p),dep,"en");
  String html=(String)d.get("html");
  assertEquals(1,d.get("copyNo"));assertEquals(false,d.get("duplicate"));assertEquals(true,d.get("official"));
  assertEquals(BillingCore.sha(html),d.get("contentDigest"));
  assertTrue(html.contains("Deposit receipt")&&html.contains("3.00 XTS")&&html.contains("Test deposit")&&html.contains("TEST FOOTER DOC-M19-10"));
  assertEquals(2,s.printDepositReceipt(f.c(p),dep,"en").get("copyNo"),"a reprint is a DUPLICATE");
  assertTrue(((String)s.printDepositReceipt(f.c(p),dep,"en").get("html")).contains("DUPLICATE 3"));
  // an id of another kind is never a deposit, and a deposit is never a refund
  f.openShift(f.cashierA,0);
  UUID pay=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",2200,"DR-1","externalRef","tr-1"),"paymentId");
  code("not_found",()->s.printDepositReceipt(f.c(p),pay,"en"));
  code("not_found",()->s.printDepositReceipt(f.c(p),acct,"en"));
  code("not_found",()->s.printCreditNote(f.c(p),dep,"en"));
  // another facility sees nothing
  var o=fx();var os=svc(o);template(o,os,"DOC-M19-10");
  code("not_found",()->os.printDepositReceipt(o.c(printer(o)),dep,"en"));
  // verification of the printed copy works as for every other document
  assertEquals("VALID",s.verify(p,(String)d.get("documentId"),((String)d.get("contentDigest")).substring(0,16)).get("status"));
 }

 /** Drawing 1, Check a document: the number on the paper is accepted, and a recent document is never "Not found". */
 @Test void theNumberPrintedOnThePaperIsAcceptedByCheckADocument(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"P11");template(f,s,"DOC-M19-10");
  f.openShift(f.cashierA,0);
  UUID pay=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",2200,"CK-1","externalRef","ck-1"),"paymentId");
  // paid but never printed: found by its number, without a copy
  long no=host.admin().queryForObject("SELECT receipt_number FROM medicuria_operations.m19_receipts WHERE facility_id=? AND payment_id=?",Long.class,f.fac,pay);
  var before=s.verify(p,"RC-"+no,null);
  assertEquals("FOUND",before.get("status"));assertNull(before.get("documentId"));assertEquals(String.valueOf(no),before.get("documentNumber"));
  var d=s.printReceipt(f.c(p),pay,"en");
  assertTrue(((String)d.get("html")).contains("N° RC-"+no),"the number to type is on the paper");
  assertTrue(((String)d.get("html")).contains("&amp;sig="+d.get("verificationCode")));
  for(String typed:List.of(String.valueOf(no),"RC-"+no,"rc "+no,"000"+no)){
   var v=s.verify(p,typed,(String)d.get("verificationCode"));
   assertEquals("VALID",v.get("status"),typed);assertEquals("P11",v.get("docCode"),typed);assertEquals("PAID",v.get("recordState"),typed);
  }
  assertEquals("MISMATCH",s.verify(p,"RC-"+no,"0000000000000000").get("status"));
  for(String unknown:List.of("999999999","INV-999999999","not a number"))assertEquals("NOT_FOUND",s.verify(p,unknown,null).get("status"),unknown);
  @SuppressWarnings("unchecked") var recent=(List<java.util.Map<String,Object>>)s.verify(p,null,null).get("recent");
  assertFalse(recent.isEmpty());
  for(var r:recent){assertEquals("FOUND",r.get("status"));assertEquals(String.valueOf(no),r.get("documentNumber"));}
  // another facility does not see the number
  var o=fx();assertEquals("NOT_FOUND",svc(o).verify(printer(o),"RC-"+no,null).get("status"));
 }

 @Test void aNumberSharedByAReceiptAndAnInvoiceShowsTheReceiptAndOffersTheInvoice(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  f.openShift(f.cashierA,0);
  UUID inv=f.issuedInvoice();
  f.pay(f.cashierA,inv,"BANK",2200,"SH-1","externalRef","sh-1");
  long rc=host.admin().queryForObject("SELECT max(receipt_number) FROM medicuria_operations.m19_receipts WHERE facility_id=?",Long.class,f.fac);
  long in=host.admin().queryForObject("SELECT invoice_number FROM medicuria_operations.m19_invoices WHERE facility_id=? AND invoice_id=?",Long.class,f.fac,inv);
  assertEquals(rc,in,"each kind is numbered from the same start");
  var v=s.verify(p,String.valueOf(rc),null);
  assertEquals("P11",v.get("docCode"));
  assertEquals(List.of(java.util.Map.of("docCode","P10","documentNumber",String.valueOf(in),"lookup","INV-"+in)),v.get("alternatives"));
  assertEquals("P10",s.verify(p,"INV-"+in,null).get("docCode"));
 }

 @Test void refundRouteIsTheExistingCreditNoteForASettledRefundOnly(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-06");
  f.openShift(f.cashierA,0);
  UUID pay=f.id(f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"RF-1","receivedMinor",2200),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),pay,f.m("amountMinor",500,"reason","synthetic overcharge")),"refundId");
  code("refund_not_printable",()->s.printCreditNote(f.c(p),rid,"en"));
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  code("refund_not_printable",()->s.printCreditNote(f.c(p),rid,"en"));
  f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","payout-1"));
  var d=s.printCreditNote(f.c(p),rid,"en");
  assertEquals("DOC-M19-06",d.get("docCode"));assertTrue(((String)d.get("html")).contains("payout-1"));
  code("not_found",()->s.printCreditNote(f.c(p),pay,"en"));
 }

 @Test void interimBillIsMarkedNotFinalAndANewFigureIsANewOriginal(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-11");
  UUID acct=f.account();f.postedCharge(acct,"CC1",2);
  UUID dep=deposit(f,acct);assertNotNull(dep);
  var d1=s.printPreviewSummary(f.c(p),acct,"en");
  String html=(String)d1.get("html");
  assertTrue(html.contains("Interim bill")&&html.contains("NOT A FINAL INVOICE")&&html.contains("data-not-final=\"true\""));
  assertTrue(html.contains("22.00 XTS"),"unbilled 2000 net + 200 tax");assertTrue(html.contains("19.00 XTS"),"net payable 2200 - 300 deposit");
  assertEquals(1,d1.get("copyNo"));
  assertEquals(2,s.printPreviewSummary(f.c(p),acct,"en").get("copyNo"),"same figures again are a DUPLICATE");
  f.postedCharge(acct,"CC2",1);
  assertEquals(1,s.printPreviewSummary(f.c(p),acct,"en").get("copyNo"),"different figures are a new original");
  code("not_found",()->s.printPreviewSummary(f.c(p),UUID.randomUUID(),"en"));
  var o=fx();var os=svc(o);template(o,os,"DOC-M19-11");
  code("not_found",()->os.printPreviewSummary(o.c(printer(o)),acct,"en"));
 }

 /** With an issued invoice on the account the interim bill is printed too: it once failed there, because the credited amount was not read. */
 @Test void interimBillIsPrintedForAnAccountWithAnIssuedInvoice(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-11");
  UUID acct=accountOf(f,f.issuedInvoice());f.postedCharge(acct,"CC2",1);
  var d=s.printPreviewSummary(f.c(p),acct,"en");
  assertEquals("DOC-M19-11",d.get("docCode"));assertEquals(1,d.get("copyNo"));
  String html=(String)d.get("html");
  assertTrue(html.contains("NOT A FINAL INVOICE"));assertTrue(html.contains("22.00 XTS"),"the issued invoice of 2000 net + 200 tax");
 }

 @Test void dischargeReceiptFollowsThePaymentClearancePolicy(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-12");
  UUID inv=f.issuedInvoice();UUID acct=accountOf(f,inv);
  code("account_not_cleared:UNPAID",()->s.printDischargeReceipt(f.c(p),acct,"en"));
  f.openShift(f.cashierA,0);
  f.pay(f.cashierA,inv,"CASH",1000,"DC-1","receivedMinor",1000);
  code("account_not_cleared:PARTIAL",()->s.printDischargeReceipt(f.c(p),acct,"en"));
  f.pay(f.cashierA,inv,"CASH",1200,"DC-2","receivedMinor",1200);
  var d=s.printDischargeReceipt(f.c(p),acct,"en");
  String html=(String)d.get("html");
  assertTrue(html.contains("Discharge receipt")&&html.contains("PAID")&&!html.contains("NOT A FINAL INVOICE"));
  assertEquals(1,d.get("copyNo"));
  assertEquals(2,s.printDischargeReceipt(f.c(p),acct,"en").get("copyNo"),"a reprint of the same clearance is a DUPLICATE");
  // an account with nothing charged is not cleared (NO_CHARGE)
  code("account_not_cleared:NO_CHARGE",()->s.printDischargeReceipt(f.c(p),f.account(),"en"));
  var o=fx();var os=svc(o);template(o,os,"DOC-M19-12");
  code("not_found",()->os.printDischargeReceipt(o.c(printer(o)),acct,"en"));
 }

 @Test void theBooksArePrintedForTheChosenDaysInTheUnitsOfTheCurrency(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-13");template(f,s,"DOC-M19-28");
  f.issuedInvoice();
  var longAgo=java.time.Instant.parse("2000-01-01T00:00:00Z");
  String all=(String)s.printLedgerReport(f.c(p),"trial","en").get("html");
  assertTrue(all.contains("first entry / today"));assertFalse(all.contains("null / null"));
  assertFalse(((String)s.printLedgerReport(f.c(p),"trial","en",null,null,null,longAgo).get("html")).contains("A_AR"),"nothing was posted before that day");
  // The balance sheet shows its official lines and its account detail in the same units.
  var sheet=s.printLedgerReport(f.c(p),"bilan","en");
  assertTrue(((String)sheet.get("html")).contains("A_AR"));
  assertFalse(((String)s.printLedgerReport(f.c(p),"bilan","en",null,null,null,longAgo).get("html")).contains("A_AR"));
 }

 @Test void ledgerTrialBalancePrintsPerCurrencyAndTheStatementsViewIsRefused(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-13");
  f.issuedInvoice();
  var d=s.printLedgerReport(f.c(p),"trial","en");
  String html=(String)d.get("html");
  assertTrue(html.contains("Ledger trial balance")&&html.contains("A_AR")&&html.contains("Balanced"));
  assertEquals(2,s.printLedgerReport(f.c(p),"trial","en").get("copyNo"));
  // the old "statements" view was replaced by the served bilan and result views (DOC-M19-28/29); it is now an unknown view
  code("invalid_view",()->s.printLedgerReport(f.c(p),"statements","en"));
  code("invalid_view",()->s.printLedgerReport(f.c(p),"other","en"));
  // another facility prints its own (empty) ledger, never these figures
  var o=fx();var os=svc(o);template(o,os,"DOC-M19-13");
  assertFalse(((String)os.printLedgerReport(o.c(printer(o)),"trial","en").get("html")).contains("A_AR"));
 }

 @Test void expenseVoucherRefusesUnknownIdsAndOtherFacilities(){
  ready();
  Boolean table=host.admin().queryForObject("SELECT to_regclass('medicuria_operations.m19_expenses') IS NOT NULL",Boolean.class);
  Assumptions.assumeTrue(Boolean.TRUE.equals(table),"m19_expenses (V506) not present");
  var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-14");
  code("not_found",()->s.printExpenseVoucher(f.c(p),UUID.randomUUID(),"en"));
  code("not_found",()->s.printExpenseVoucher(f.c(p),f.account(),"en"));
 }
 /** Finance audit F4g: the stored copies are read in parts, newest first, with their number in all; a part outside the bounds is refused. */
 @SuppressWarnings("unchecked") @Test void storedCopiesAreReadInPartsNewestFirstWithTheirTotal(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"P11");
  f.openShift(f.cashierA,0);
  UUID pay=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",2200,"CK-9","externalRef","ck-9"),"paymentId");
  // The receipt and two more copies of it: three stored copies.
  for(int i=0;i<3;i++)s.printReceipt(f.c(p),pay,"en");
  var first=s.verify(p,null,null,2,0);var next=s.verify(p,null,null,2,2);
  assertEquals(3L,((Number)first.get("recentTotal")).longValue());assertEquals(0,first.get("recentOffset"));assertEquals(2,next.get("recentOffset"));
  List<Map<String,Object>> a=(List<Map<String,Object>>)first.get("recent"),b=(List<Map<String,Object>>)next.get("recent");
  assertEquals(2,a.size());assertEquals(1,b.size());
  assertFalse(a.stream().anyMatch(x->x.get("documentId").equals(b.getFirst().get("documentId"))),"no copy stands in two parts");
  // The old call is the first 20, as before.
  assertEquals(3,((List<?>)s.verify(p,null,null).get("recent")).size());
  code("invalid_limit",()->s.verify(p,null,null,0,0));code("invalid_limit",()->s.verify(p,null,null,101,0));code("invalid_offset",()->s.verify(p,null,null,20,-1));
 }
}
