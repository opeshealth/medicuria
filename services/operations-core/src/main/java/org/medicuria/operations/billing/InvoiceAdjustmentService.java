package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingLedgerPort.AllocationView;

/**
 * Invoice-level adjustments reached from the invoice screen. Payer allocation is a thin adapter over the existing
 * {@link BillingService#allocatePayerShare}: no new business rule, permission m19:payer is enforced there. The business key is
 * derived from the actor and the Idempotency-Key, so a retry of the same request is a replay and never a second allocation.
 */
@Service
public class InvoiceAdjustmentService {
 private final BillingService billing;
 public InvoiceAdjustmentService(BillingService billing){this.billing=billing;}

 static String allocationKey(Cmd c){return "INVOICE-ALLOC|"+c.actor().actor()+"|"+c.id();}

 public AllocationView allocate(Cmd c,UUID invoiceId,Map<String,Object> raw){
  c.actor().require("m19:payer");   // checked here too, before the body is read; allocatePayerShare checks it again
  Body b=Body.of(raw,"payerRef","claimRef","amountMinor");
  return billing.allocatePayerShare(c,invoiceId,b.text("payerRef",120),b.optText("claimRef",120),b.minor("amountMinor"),allocationKey(c));
 }
}
