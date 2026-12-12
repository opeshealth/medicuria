package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.dao.DataAccessException;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Invoice-screen payer allocation, credit notes and manual payments (V510) on real PostgreSQL (BillingPgTest facility fixture). Synthetic identities only. */
final class InvoiceAdjustmentPgTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 @Test void allocationReplayIsOneAllocationAndScopeAndPermissionAreEnforced(){
  ready();
  BillingPgTest.Fx f=new BillingPgTest().new Fx(false).configured();
  UUID inv=f.issuedInvoice();
  var svc=new InvoiceAdjustmentService(f.billing,f.core,f.cashier);
  Cmd c=f.c(f.payer);
  var a1=svc.allocate(c,inv,f.m("payerRef","payer-1","amountMinor",1000));
  assertEquals("ALLOCATED",a1.status());
  // same Idempotency-Key (same command) is a replay: same allocation, one row, one ledger entry
  var a2=svc.allocate(c,inv,f.m("payerRef","payer-1","amountMinor",1000));
  assertEquals(a1.allocationId(),a2.allocationId());
  assertEquals(1,f.count("m19_payer_allocations"));
  f.balancedLedger();
  // same key with a different request is refused
  assertEquals("idempotency_collision",assertThrows(BillingException.class,()->svc.allocate(c,inv,f.m("payerRef","payer-1","amountMinor",999))).getMessage());
  // unknown fields are refused, not ignored
  assertEquals("unknown_field",assertThrows(BillingException.class,()->svc.allocate(f.c(f.payer),inv,f.m("payerRef","p","amountMinor",1,"businessKey","x"))).getMessage());
  // a cashier without m19:payer is refused
  assertThrows(WorkflowViolation.class,()->svc.allocate(f.c(f.cashierA),inv,f.m("payerRef","payer-1","amountMinor",10)));
  // another facility cannot see the invoice
  var intruder=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:payer","m19:read"));
  assertThrows(BillingException.class,()->svc.allocate(new Cmd(intruder,UUID.randomUUID()),inv,f.m("payerRef","payer-1","amountMinor",10)));
  assertEquals(1,f.count("m19_payer_allocations"));
 }

 private static void code(String expected,org.junit.jupiter.api.function.Executable e){
  BillingException x=assertThrows(BillingException.class,e);
  assertTrue(x.getMessage().startsWith(expected),"expected "+expected+" got "+x.getMessage());
 }
 private static long n(Object o){return ((Number)o).longValue();}

 @Test void creditNoteReducesTheBalanceReversesTheLedgerAndSettlesAtZero(){
  ready();
  BillingPgTest t=new BillingPgTest();
  BillingPgTest.Fx f=t.new Fx(false).configured();
  UUID inv=f.issuedInvoice();   // 2000 revenue (A_REV) + 200 tax (A_TAX) = 2200
  var svc=new InvoiceAdjustmentService(f.billing,f.core,f.cashier);
  code("amount_exceeds_balance",()->svc.creditNote(f.c(f.issuer),inv,f.m("amountMinor",2201,"reason","goodwill")));
  code("invalid_amountMinor",()->svc.creditNote(f.c(f.issuer),inv,f.m("amountMinor",0,"reason","goodwill")));
  assertThrows(BillingException.class,()->svc.creditNote(f.c(f.issuer),inv,f.m("amountMinor",10)));   // reason required
  assertThrows(WorkflowViolation.class,()->svc.creditNote(f.c(f.cashierA),inv,f.m("amountMinor",10,"reason","x")));   // needs m19:cancel_invoice
  var intruder=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:cancel_invoice","m19:read"));
  code("not_found",()->svc.creditNote(new Cmd(intruder,UUID.randomUUID()),inv,f.m("amountMinor",10,"reason","x")));
  assertEquals(0,f.count("m19_invoice_credit_notes"));

  Cmd c=f.c(f.issuer);
  var cn=svc.creditNote(c,inv,f.m("amountMinor",1100,"reason","price agreed with patient"));
  assertEquals(1L,n(cn.get("creditNoteNumber")));assertEquals("ISSUED",cn.get("invoiceStatus"));assertEquals(1100L,n(cn.get("patientDueMinor")));
  assertEquals(cn.get("creditNoteId"),svc.creditNote(c,inv,f.m("amountMinor",1100,"reason","price agreed with patient")).get("creditNoteId"));   // replay
  assertEquals(1,f.count("m19_invoice_credit_notes"));
  // reversal in proportion of what the charges credited: revenue 1000, tax 100, against patient receivable 1100
  Map<String,Long> lines=new TreeMap<>();
  for(var r:t.admin().queryForList("SELECT l.account_code,l.debit_minor-l.credit_minor AS net FROM medicuria_operations.m19_journal_lines l JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
    "WHERE j.cell_id=? AND j.facility_id=? AND j.kind='CREDIT_NOTE'",f.cell,f.fac))lines.put((String)r.get("account_code"),n(r.get("net")));
  assertEquals(Map.of("A_AR",-1100L,"A_REV",1000L,"A_TAX",100L),lines);
  f.balancedLedger();
  assertEquals(1100L,n(f.invoice(inv).get("creditedMinor")));assertEquals(1100L,n(f.invoice(inv).get("patientDueMinor")));
  // the next receipt shows the balance after the credit
  var p=f.pay(f.cashierA,inv,"BANK",600,"cn-pay-1","externalRef","BT-CN-1");
  assertEquals(500L,n(f.cashier.receipt(f.cashierA,UUID.fromString(String.valueOf(p.get("paymentId")))).get("balanceAfterMinor")));
  code("amount_exceeds_balance",()->f.pay(f.cashierA,inv,"BANK",501,"cn-pay-2","externalRef","BT-CN-2"));
  // crediting the rest settles the invoice by the ordinary settlement rule
  var last=svc.creditNote(f.c(f.issuer),inv,f.m("amountMinor",500,"reason","balance waived"));
  assertEquals("SETTLED",last.get("invoiceStatus"));assertEquals(0L,n(last.get("patientDueMinor")));assertEquals(2L,n(last.get("creditNoteNumber")));
  assertEquals("SETTLED",f.invoice(inv).get("status"));
  code("invoice_not_creditable",()->svc.creditNote(f.c(f.issuer),inv,f.m("amountMinor",1,"reason","again")));
  f.balancedLedger();
  // the register is insert-only and credited_minor never goes down
  assertThrows(DataAccessException.class,()->t.admin().update("UPDATE medicuria_operations.m19_invoice_credit_notes SET reason='x' WHERE cell_id=? AND facility_id=?",f.cell,f.fac));
  assertThrows(DataAccessException.class,()->t.admin().update("DELETE FROM medicuria_operations.m19_invoice_credit_notes WHERE cell_id=? AND facility_id=?",f.cell,f.fac));
  UUID open=f.issuedInvoice();svc.creditNote(f.c(f.issuer),open,f.m("amountMinor",100,"reason","r"));
  assertThrows(DataAccessException.class,()->t.admin().update("UPDATE medicuria_operations.m19_invoices SET credited_minor=credited_minor-1,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",f.cell,f.fac,open));

  // draft and cancelled invoices cannot be credited
  UUID acct=f.account();f.postedCharge(acct,"CC1",1);
  UUID draft=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");
  code("invoice_not_creditable",()->svc.creditNote(f.c(f.issuer),draft,f.m("amountMinor",1,"reason","r")));
  f.billing.cancelInvoice(f.c(f.issuer),draft,f.m("reason","wrong account"));
  code("invoice_not_creditable",()->svc.creditNote(f.c(f.issuer),draft,f.m("amountMinor",1,"reason","r")));
 }

 @Test void manualPaymentPaysAnExistingInvoiceWithANonCashTenderOnce(){
  ready();
  BillingPgTest.Fx f=new BillingPgTest().new Fx(false).configured();
  UUID inv=f.issuedInvoice();   // 2200
  var svc=new InvoiceAdjustmentService(f.billing,f.core,f.cashier);
  code("tender_must_be_non_cash",()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",inv.toString(),"amountMinor",100,"tenderCode","CASH","externalRef","X")));
  code("tender_requires_gateway",()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",inv.toString(),"amountMinor",100,"tenderCode","CARDX","externalRef","X")));
  code("tender_not_configured",()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",inv.toString(),"amountMinor",100,"tenderCode","NOPE","externalRef","X")));
  code("unknown_field",()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",inv.toString(),"amountMinor",100,"tenderCode","BANK","externalRef","X","receivedMinor",100)));
  assertThrows(BillingException.class,()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",inv.toString(),"amountMinor",100,"tenderCode","BANK")));   // reference required
  assertThrows(WorkflowViolation.class,()->svc.manualPayment(f.c(f.issuer),f.m("invoiceId",inv.toString(),"amountMinor",100,"tenderCode","BANK","externalRef","X")));
  code("amount_exceeds_balance",()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",inv.toString(),"amountMinor",2201,"tenderCode","BANK","externalRef","BT-BIG")));
  assertEquals(0,f.count("m19_payments"));

  Cmd c=f.c(f.cashierA);
  var p=svc.manualPayment(c,f.m("invoiceId",inv.toString(),"amountMinor",700,"tenderCode","BANK","externalRef","BT-1"));
  assertEquals("CONFIRMED",p.get("status"));assertNotNull(p.get("receiptNumber"));
  assertEquals(p.get("paymentId"),svc.manualPayment(c,f.m("invoiceId",inv.toString(),"amountMinor",700,"tenderCode","BANK","externalRef","BT-1")).get("paymentId"));   // replay
  assertEquals(1,f.count("m19_payments"));assertEquals(1,f.count("m19_manual_payment_refs"));
  assertEquals(1500L,n(f.invoice(inv).get("patientDueMinor")));
  assertEquals(1500L,n(f.cashier.receipt(f.cashierA,UUID.fromString(String.valueOf(p.get("paymentId")))).get("balanceAfterMinor")));
  f.balancedLedger();
  // the same tender reference cannot be recorded again, by anyone, on any invoice
  code("duplicate_external_reference",()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",inv.toString(),"amountMinor",10,"tenderCode","BANK","externalRef","BT-1")));
  UUID other=f.issuedInvoice();
  code("duplicate_external_reference",()->svc.manualPayment(f.c(f.actor("m19:cashier","m19:read")),f.m("invoiceId",other.toString(),"amountMinor",10,"tenderCode","BANK","externalRef","BT-1")));
  // a reference already used by an ordinary cashier payment is refused too
  f.pay(f.cashierA,other,"BANK",50,"ordinary-1","externalRef","BT-2");
  code("duplicate_external_reference",()->svc.manualPayment(f.c(f.cashierA),f.m("invoiceId",other.toString(),"amountMinor",10,"tenderCode","BANK","externalRef","BT-2")));
  // another facility can neither see the invoice nor use this facility's tender
  var intruder=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:cashier","m19:read"));
  assertThrows(BillingException.class,()->svc.manualPayment(new Cmd(intruder,UUID.randomUUID()),f.m("invoiceId",inv.toString(),"amountMinor",10,"tenderCode","BANK","externalRef","BT-9")));
  assertEquals(2,f.count("m19_payments"));assertEquals(1,f.count("m19_manual_payment_refs"));
  assertEquals(1500L,n(f.invoice(inv).get("patientDueMinor")));
 }
}
