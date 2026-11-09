package org.synqoria.operations.billing;

import java.util.List;
import java.util.UUID;
import org.synqoria.operations.billing.BillingCore.Cmd;
import org.synqoria.operations.domain.OperationWorkflow;

/**
 * PUBLISHED M19 LEDGER INTERFACE for M20 (insurance, payer authorization and claims) and any other in-process caller.
 *
 * Contract:
 *  - Every call is scoped to the caller's verified cell and facility (PostgreSQL FORCE RLS) and needs the grant noted below.
 *    The caller obtains its Actor from the verified session seam; M19 never trusts a caller-supplied scope.
 *  - Money is always a non-negative integer in MINOR units of the invoice currency. M19 never converts currency.
 *  - Mutations take a {@link Cmd} (actor + idempotency key). Re-sending the same key and arguments returns the first result;
 *    the same key with different arguments is rejected ("idempotency_collision"). Allocation additionally dedupes on the
 *    caller's stable {@code businessKey}, so a lost response can never create a second allocation.
 *  - Only ISSUED invoices accept payer allocations. The sum of live allocations plus patient payments can never exceed
 *    the invoice total. Settlement and release post balanced ledger journals in the same transaction as the state change,
 *    and publish outbox events (m19.invoice.issued, m19.invoice.settled, m19.payer_allocation.* ).
 *  - No payer, claim rule, tariff or tax value is known to M19: payerRef and claimRef are opaque M20 identifiers.
 *  - A facility must have ACTIVE posting accounts PAYER_RECEIVABLE, PATIENT_RECEIVABLE and PAYER_SETTLEMENT_CLEARING;
 *    otherwise calls fail closed with "posting_account_not_configured:&lt;ROLE&gt;" (HTTP 422).
 * Grants: reads need m19:read; mutations need m19:payer.
 */
public interface BillingLedgerPort {
 record InvoiceView(UUID invoiceId,UUID accountId,UUID patientRef,UUID encounterRef,String status,Long invoiceNumber,String currency,
   long totalMinor,long paidMinor,long payerAllocatedMinor,long payerSettledMinor,long patientDueMinor,boolean disputeOpen,long version){}
 record AllocationView(UUID allocationId,UUID invoiceId,String payerRef,String claimRef,long amountMinor,String currency,
   String businessKey,String status,String settlementRef,long version){}

 InvoiceView invoice(OperationWorkflow.Actor actor,UUID invoiceId);
 List<InvoiceView> invoicesForAccount(OperationWorkflow.Actor actor,UUID accountId);
 List<AllocationView> allocationsForInvoice(OperationWorkflow.Actor actor,UUID invoiceId);
 AllocationView allocatePayerShare(Cmd cmd,UUID invoiceId,String payerRef,String claimRef,long amountMinor,String businessKey);
 AllocationView settlePayerShare(Cmd cmd,UUID allocationId,String settlementRef);
 AllocationView releasePayerShare(Cmd cmd,UUID allocationId,String reason);
}
