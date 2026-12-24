-- M19 V1370: a bill that credit notes cover, alone or together with payments, is settled.
-- V121 allowed SETTLED only when payments and settled insurer shares made the whole total. V517 added credited_minor and the service counts it, but the
-- check did not: the last credit note of a bill, a credit note for the whole bill, and a refund that also corrects the bill were all refused.
-- The balance stays exact: what was paid, settled by a payer and credited is the total, never less and never more. No stored row is changed.
BEGIN;
ALTER TABLE medicuria_operations.m19_invoices DROP CONSTRAINT m19_inv_settled_balance;
ALTER TABLE medicuria_operations.m19_invoices ADD CONSTRAINT m19_inv_settled_balance
 CHECK(status<>'SETTLED' OR paid_minor+payer_settled_minor+credited_minor=total_minor);
COMMIT;
