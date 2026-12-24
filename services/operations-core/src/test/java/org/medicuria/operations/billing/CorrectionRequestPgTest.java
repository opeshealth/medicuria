package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/** Corrections that wait for a second person (V1326), and the tax of a credit note, on real PostgreSQL. Synthetic fixtures from {@link BillingPgTest.Fx}. */
final class CorrectionRequestPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}

 private final class Desk {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final InvoiceAdjustmentService adjustments=new InvoiceAdjustmentService(f.billing);
  final CorrectionRequestService requests=new CorrectionRequestService(f.core,f.billing,adjustments,new LedgerReportService(f.core));
  @SuppressWarnings("unchecked") Map<String,Object> credit(OperationWorkflow.Actor a,UUID invoice,long amount){
   var c=f.c(a);Map<String,Object> body=f.m("amountMinor",amount,"reason","test correction");
   return (Map<String,Object>)requests.ask("CREDIT_NOTE",c,invoice,body,()->adjustments.creditNote(c,invoice,body));
  }
 }

 @Test void withoutTheSettingTheCorrectionActsAtOnce(){
  ready();var d=new Desk();var f=d.f;UUID inv=f.issuedInvoice();
  assertNotNull(d.credit(f.issuer,inv,100).get("creditNoteId"));
  assertEquals(0,f.count("m19_correction_requests"));
 }

 /** The cashier's own right for the insurer's share is enough; without either right the step is refused. */
 @Test void aJobWithOnlyTheShareRightBillsTheInsurersShare(){
  ready();var d=new Desk();
  var job=new OperationWorkflow.Actor(UUID.randomUUID(),d.f.cell,d.f.fac,Set.of("m19:read","m19:payer_share"));
  assertEquals("done",d.requests.ask("PAYER_SHARE",d.f.c(job),UUID.randomUUID(),Map.of(),()->"done"));
  var other=new OperationWorkflow.Actor(UUID.randomUUID(),d.f.cell,d.f.fac,Set.of("m19:read"));
  assertThrows(RuntimeException.class,()->d.requests.ask("PAYER_SHARE",d.f.c(other),UUID.randomUUID(),Map.of(),()->"done"));
 }
 @Test void withTheSettingAnotherPersonDecidesAndTheCorrectionIsCarriedOutOnce(){
  ready();var d=new Desk();var f=d.f;UUID inv=f.issuedInvoice();
  f.setting("credit_note_needs_second_person",1);
  var asked=d.credit(f.issuer,inv,300);UUID id=f.id(asked,"requestId");
  assertEquals("REQUESTED",asked.get("status"));assertEquals(0,f.count("m19_credit_notes"));
  code("correction_already_requested",()->d.credit(f.issuer,inv,200));
  assertThrows(RuntimeException.class,()->d.adjustments.creditNote(f.c(f.issuer),inv,f.m("amountMinor",300,"reason","straight")),"the database refuses a correction nobody approved");
  assertEquals(0,f.count("m19_credit_notes"));
  var self=new OperationWorkflow.Actor(f.issuer.actor(),f.cell,f.fac,Set.of("m19:refund_approve"));
  code("maker_checker_violation",()->d.requests.decide(f.c(self),id,f.m("decision","APPROVE")));
  code("reason_required",()->d.requests.decide(f.c(f.supervisor),id,f.m("decision","REJECT")));
  var c=f.c(f.supervisor);
  assertEquals("APPROVED",d.requests.decide(c,id,f.m("decision","APPROVE")).get("status"));
  assertEquals("APPROVED",d.requests.decide(c,id,f.m("decision","APPROVE")).get("status"),"a retry is a replay");
  assertEquals(1,f.count("m19_credit_notes"));
  code("invalid_state",()->d.requests.decide(f.c(f.supervisor),id,f.m("decision","APPROVE")));
  assertEquals("APPROVED",d.requests.list(f.supervisor,null).getFirst().get("status"));
  f.balancedLedger();
 }

 @Test void aRefusedRequestChangesNothing(){
  ready();var d=new Desk();var f=d.f;UUID charge=f.postedCharge(f.account(),"CC1",1);
  f.setting("charge_reversal_needs_second_person",1);
  var c=f.c(f.clerk);Map<String,Object> body=f.m("reason","entered twice");
  @SuppressWarnings("unchecked") var asked=(Map<String,Object>)d.requests.ask("CHARGE_REVERSAL",c,charge,body,()->f.billing.reverseCharge(c,charge,body));
  assertEquals("REJECTED",d.requests.decide(f.c(f.supervisor),f.id(asked,"requestId"),f.m("decision","REJECT","note","not a duplicate")).get("status"));
  assertEquals("POSTED",host.admin().queryForObject("SELECT status FROM medicuria_operations.m19_charges WHERE facility_id=? AND charge_id=?",String.class,f.fac,charge));
 }

 @Test void cancellingAtOnceFollowsTheHospitalsChoice(){
  ready();var d=new Desk();var f=d.f;
  d.requests.directCancellation(f.issuer);
  f.setting("invoice_cancellation_needs_request",1);
  code("cancellation_needs_request",()->d.requests.directCancellation(f.issuer));
 }

 /** Small credit notes one after the other give back exactly the tax and the net of the invoice, never more than a line holds. */
 @Test void creditNotesInPartsGiveBackExactlyTheTaxOfTheInvoice(){
  ready();var d=new Desk();var f=d.f;UUID inv=f.issuedInvoice();
  for(long part:new long[]{7,333,1,859,1000})d.adjustments.creditNote(f.c(f.issuer),inv,f.m("amountMinor",part,"reason","part"));
  assertEquals(2200L,host.admin().queryForObject("SELECT credited_minor FROM medicuria_operations.m19_invoices WHERE facility_id=? AND invoice_id=?",Long.class,f.fac,inv));
  assertEquals("SETTLED",f.invoice(inv).get("status"),"nothing is left to pay");
  var t=host.admin().queryForMap("SELECT COALESCE(sum(CASE WHEN account_code='A_TAX' THEN debit_minor END),0) tax,COALESCE(sum(CASE WHEN account_code='A_REV' THEN debit_minor END),0) net FROM medicuria_operations.m19_journal_lines WHERE facility_id=?",f.fac);
  assertEquals(200L,((Number)t.get("tax")).longValue());assertEquals(2000L,((Number)t.get("net")).longValue());
  // the database still refuses a settled bill whose money and credits are not exactly its total
  UUID open=f.issuedInvoice();d.adjustments.creditNote(f.c(f.issuer),open,f.m("amountMinor",2199,"reason","all but one"));
  assertEquals("ISSUED",f.invoice(open).get("status"));
  var refused=assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->host.admin().update("UPDATE medicuria_operations.m19_invoices SET status='SETTLED',settled_at=now(),version=version+1 WHERE facility_id=? AND invoice_id=?",f.fac,open));
  assertTrue(String.valueOf(refused.getMessage()).contains("m19_inv_settled_balance"));
  f.balancedLedger();
 }

 @Test void aTaxShareIsRoundedHalfUpInWholeUnits(){
  assertEquals(0L,BillingService.taxShare(200,5,2200));assertEquals(1L,BillingService.taxShare(200,6,2200));
  assertEquals(200L,BillingService.taxShare(200,2200,2200));assertEquals(0L,BillingService.taxShare(200,1,0));
  assertEquals(Long.MAX_VALUE/2,BillingService.taxShare(Long.MAX_VALUE/2,Long.MAX_VALUE,Long.MAX_VALUE),"no overflow on large amounts");
 }
}
