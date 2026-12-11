package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Invoice-screen payer allocation on real PostgreSQL (reuses the BillingPgTest facility fixture). Synthetic identities only. */
final class InvoiceAdjustmentPgTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 @Test void allocationReplayIsOneAllocationAndScopeAndPermissionAreEnforced(){
  ready();
  BillingPgTest.Fx f=new BillingPgTest().new Fx(false).configured();
  UUID inv=f.issuedInvoice();
  var svc=new InvoiceAdjustmentService(f.billing);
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
}
