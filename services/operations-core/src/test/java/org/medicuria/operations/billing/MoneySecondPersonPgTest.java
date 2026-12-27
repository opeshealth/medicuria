package org.medicuria.operations.billing;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The money decisions that need a second person until the hospital decides otherwise (V1740), on real PostgreSQL. Each one: refused to the person who took
 * the first step, allowed with its own setting at 0 and no other, stamped on the row, and with a line of its own in the audit. Synthetic fixtures only.
 */
final class MoneySecondPersonPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void refused(org.junit.jupiter.api.function.Executable e){assertEquals("maker_checker_violation",assertThrows(BillingException.class,e).getMessage());}
 /** The same person with other rights: one who asks and may also decide. */
 private static OperationWorkflow.Actor also(BillingPgTest.Fx f,OperationWorkflow.Actor a,String...rights){return new OperationWorkflow.Actor(a.actor(),f.cell,f.fac,Set.of(rights));}
 /** The audit says once that one person took both steps, and nothing is sent to another service for it. */
 private void alone(BillingPgTest.Fx f,UUID id){
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE cell_id=? AND entity_id=? AND action='DECIDED_WITHOUT_SECOND_PERSON'",Integer.class,f.cell,id));
  assertEquals(0,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE cell_id=? AND entity_id=? AND payload->>'action'='DECIDED_WITHOUT_SECOND_PERSON'",Integer.class,f.cell,id));
 }
 private boolean stamped(String table,String key,UUID id){
  return Boolean.TRUE.equals(host.admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations."+table+" WHERE "+key+"=?",Boolean.class,id));
 }

 @Test void aRefundFollowsItsOwnSettingAndTheDatabaseChecksTheSame(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);
  UUID payment=f.id(f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"ms-1","receivedMinor",2200),"paymentId");
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",300,"reason","Test overpaid")),"refundId");
  var both=also(f,f.cashierA,"m19:refund_approve","m19:cashier","m19:read");
  f.setting("invoice_cancellation_needs_second_person",0); // another decision's setting opens nothing here
  refused(()->f.cashier.decideRefund(f.c(both),refund,f.m("decision","APPROVE")));
  // The database refuses it too, also when the writer sends the stamp.
  assertThrows(Exception.class,()->f.core.scoped(both,()->f.core.jdbc.update("UPDATE medicuria_operations.m19_refunds SET status='APPROVED',decided_by=?,decided_at=now(),version=version+1 WHERE refund_id=?",both.actor(),refund)));
  assertThrows(Exception.class,()->f.core.scoped(both,()->f.core.jdbc.update("UPDATE medicuria_operations.m19_refunds SET status='APPROVED',decided_by=?,decided_at=now(),single_person_allowed=true,version=version+1 WHERE refund_id=?",both.actor(),refund)));
  assertEquals(false,f.cashier.refunds(both,"REQUESTED").getFirst().get("ownDecisionAllowed"));
  f.setting("refund_needs_second_person",0);
  assertEquals(true,f.cashier.refunds(both,"REQUESTED").getFirst().get("ownDecisionAllowed"));
  assertEquals("APPROVED",f.cashier.decideRefund(f.c(both),refund,f.m("decision","APPROVE")).get("status"));
  alone(f,refund);assertTrue(stamped("m19_refunds","refund_id",refund));
  // The choice of the day of the decision stays on the row: paying it out later is not stopped.
  f.setting("refund_needs_second_person",1);
  assertEquals("SETTLED",f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","drawer")).get("status"));
  assertTrue(stamped("m19_refunds","refund_id",refund));f.balancedLedger();
 }

 @Test void anotherPersonLeavesNoLineAboutOnePerson(){
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);f.setting("refund_needs_second_person",0);
  UUID payment=f.id(f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"ms-2","receivedMinor",2200),"paymentId");
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",100,"reason","Test")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),refund,f.m("decision","APPROVE"));
  assertEquals(0,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE entity_id=? AND action='DECIDED_WITHOUT_SECOND_PERSON'",Integer.class,refund));
 }

 @Test void aTransferIsCheckedByItsCashierOnlyWhenTheHospitalSaysSo(){
  ready();var f=host.new Fx(false).configured();var both=also(f,f.cashierA,"m19:payment_verify","m19:read");
  UUID payment=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",2200,"ms-3","externalRef","MS-REF-1"),"paymentId");
  refused(()->f.billing.clearance.verifyPayment(f.c(both),payment,f.m("evidenceRef","statement")));
  refused(()->f.cashier.notReceived(f.c(both),payment,f.m("reason","not on the statement")));
  assertThrows(Exception.class,()->f.core.scoped(both,()->f.core.jdbc.update("INSERT INTO medicuria_operations.m19_payment_verifications(cell_id,facility_id,payment_id,evidence_ref,verified_by,single_person_allowed) VALUES(?,?,?,'x',?,true)",f.cell,f.fac,payment,both.actor())));
  f.setting("transfer_check_needs_second_person",0);
  assertEquals(true,f.billing.clearance.verifyPayment(f.c(both),payment,f.m("evidenceRef","statement")).get("verified"));
  alone(f,payment);assertTrue(stamped("m19_payment_verifications","payment_id",payment));
 }

 @Test void creditAndADisputeFollowTheirOwnSettings(){
  ready();var f=host.new Fx(false).configured();var clr=f.billing.clearance;UUID account=f.account();
  var asks=f.actor("m19:coverage_request","m19:read");var both=also(f,asks,"m19:coverage_approve","m19:read");
  UUID coverage=f.id(clr.requestCoverage(f.c(asks),account,f.m("kind","EXEMPTION","basisRef","TEST","validUntil",Instant.now().plusSeconds(86400).toString())),"coverageId");
  refused(()->clr.decideCoverage(f.c(both),coverage,f.m("decision","REJECT")));
  f.setting("credit_exemption_needs_second_person",0);
  assertEquals(true,clr.coverageRequests(both,"REQUESTED").getFirst().get("ownDecisionAllowed"));
  assertEquals("REJECTED",clr.decideCoverage(f.c(both),coverage,f.m("decision","REJECT")).get("status"));alone(f,coverage);

  UUID dispute=f.id(f.billing.raiseDispute(f.c(f.clerk),f.issuedInvoice(),f.m("reason","Test")),"disputeId");var resolves=also(f,f.clerk,"m19:dispute_resolve");
  refused(()->f.billing.resolveDispute(f.c(resolves),dispute,f.m("outcome","REJECTED","resolutionRef","R1")));
  f.setting("dispute_needs_second_person",0);
  assertEquals("REJECTED",f.billing.resolveDispute(f.c(resolves),dispute,f.m("outcome","REJECTED","resolutionRef","R1")).get("status"));alone(f,dispute);
 }
}
