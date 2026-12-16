-- M19 V523: the drawn interim bill ("Bill to" + "Due date", 1-cashier-billing-finance.html) records who the
-- draft is billed to and when it falls due. bill_to_payer_ref is the M20 payer the draft is addressed to
-- (null = the patient); payer shares are still allocated on the issued invoice. Rollback: drop both columns.
BEGIN;

ALTER TABLE medicuria_operations.m19_invoices ADD COLUMN bill_to_payer_ref uuid;
ALTER TABLE medicuria_operations.m19_invoices ADD COLUMN due_date date;

COMMIT;
