package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.billing.BillingLedgerPort.AllocationView;

/**
 * Invoice-level adjustments reached from the invoice screen. Payer allocation is a thin adapter over the existing
 * {@link BillingService#allocatePayerShare}: no new business rule, permission m19:payer or m19:payer_share is enforced there. The business key is
 * derived from the actor and the Idempotency-Key, so a retry of the same request is a replay and never a second allocation.
 */
@Service
public class InvoiceAdjustmentService {
 private final BillingService billing;
 public InvoiceAdjustmentService(BillingService billing){this.billing=billing;}

 static String allocationKey(Cmd c){return "INVOICE-ALLOC|"+c.actor().actor()+"|"+c.id();}

 public AllocationView allocate(Cmd c,UUID invoiceId,Map<String,Object> raw){return allocate(c,invoiceId,raw,AgreedShare.Answer.UNREAD);}
 /** {@code agreed}: what the insurance service said about this insurer; {@code reason} in the body: why another share is billed ({@link AgreedShare}). */
 public AllocationView allocate(Cmd c,UUID invoiceId,Map<String,Object> raw,AgreedShare.Answer agreed){
  BillingService.requireShare(c.actor());   // checked here too, before the body is read; allocatePayerShare checks it again
  Body b=Body.of(raw,"payerRef","claimRef","amountMinor","reason");
  String payer=b.text("payerRef",120),why=b.optText("reason",240);long amount=b.minor("amountMinor");
  return billing.allocatePayerShare(c,invoiceId,payer,b.optText("claimRef",120),amount,allocationKey(c),total->billing.checkShare(c,invoiceId,total,payer,amount,agreed,why));
 }
 /** A share a second person approved: it was compared when it was asked, and that outcome is kept with it. Null: asked before the rule existed, so not compared. */
 AllocationView allocateApproved(Cmd c,UUID invoiceId,Map<String,Object> raw,AgreedShare.Check asked){
  Body b=Body.of(raw,"payerRef","claimRef","amountMinor");
  return billing.allocatePayerShare(c,invoiceId,b.text("payerRef",120),b.optText("claimRef",120),b.minor("amountMinor"),allocationKey(c),total->asked);
 }

 /** Allocate a percentage of the invoice total to one payer (drawn "Payers" split): floor(total x percentBp / 10000),
  *  then the ordinary allocation rules apply (balance, idempotency, journal). */
 public AllocationView allocatePercent(Cmd c,UUID invoiceId,Map<String,Object> raw){return allocatePercent(c,invoiceId,raw,AgreedShare.Answer.UNREAD);}
 /** Gives a payer a share of the invoice total in basis points (10000 = all). Cut down to whole minor units: the remainder stays with the patient. */
 public AllocationView allocatePercent(Cmd c,UUID invoiceId,Map<String,Object> raw,AgreedShare.Answer agreed){
  BillingService.requireShare(c.actor());
  Body b=Body.of(raw,"payerRef","percentBp","claimRef","reason");
  long bp=b.minor("percentBp");
  if(bp<=0||bp>10000)throw BillingException.bad("invalid_percentBp");
  String payer=b.text("payerRef",120),claim=b.optText("claimRef",120),why=b.optText("reason",240);
  var inv=billing.invoice(c.actor(),invoiceId);
  long amount=inv.totalMinor()*bp/10000;
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  return billing.allocatePayerShare(c,invoiceId,payer,claim,amount,allocationKey(c)+"|pct"+bp+"|"+payer,
   total->billing.checkShare(c,invoiceId,total,payer,amount,agreed,why));
 }
 /** Settle one allocation from the invoice screen (drawn "Settle or release"). */
 public AllocationView settle(Cmd c,UUID invoiceId,UUID allocationId,Map<String,Object> raw){
  c.actor().require("m19:payer");
  Body b=Body.of(raw,"settlementRef");
  checkAllocation(c.actor(),invoiceId,allocationId);
  return billing.settlePayerShare(c,allocationId,b.text("settlementRef",160));
 }
 /** Release one allocation back to the patient from the invoice screen. */
 public AllocationView release(Cmd c,UUID invoiceId,UUID allocationId,Map<String,Object> raw){
  BillingService.requireShare(c.actor());
  Body b=Body.of(raw,"reason");
  checkAllocation(c.actor(),invoiceId,allocationId);
  return billing.releasePayerShare(c,allocationId,b.text("reason",240));
 }
 /** Write off one allocation (refused claim given up on the insurer; the amount returns to the patient receivable). */
 public AllocationView writeOff(Cmd c,UUID invoiceId,UUID allocationId,Map<String,Object> raw){
  c.actor().require("m19:payer");
  Body b=Body.of(raw,"reason");
  checkAllocation(c.actor(),invoiceId,allocationId);
  return billing.writeOffAllocation(c,allocationId,b.text("reason",240));
 }
 /** Clear a settled allocation out of clearing into a tender account (fault 4). */
 public Map<String,Object> clearSettlement(Cmd c,UUID invoiceId,UUID allocationId,Map<String,Object> raw){
  c.actor().require("m19:payer");
  Body b=Body.of(raw,"tenderCode","settlementRef");
  checkAllocation(c.actor(),invoiceId,allocationId);
  return billing.clearSettlement(c,allocationId,raw);
 }
 /** Credit note on an issued invoice (V517): reversing journal, credited total only grows. */
 public Map<String,Object> creditNote(Cmd c,UUID invoiceId,Map<String,Object> raw){
  c.actor().require("m19:cancel_invoice");
  Body.of(raw,"amountMinor","reason");
  return billing.creditNote(c,invoiceId,raw);
 }
 private void checkAllocation(OperationWorkflow.Actor actor,UUID invoiceId,UUID allocationId){
  for(var v:billing.allocationsForInvoice(actor,invoiceId))if(v.allocationId().equals(allocationId))return;
  throw BillingException.notFound("not_found");
 }
}
