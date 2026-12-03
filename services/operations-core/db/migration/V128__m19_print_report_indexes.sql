-- MEDICURIA M19 - V128: supporting indexes for the shift reconciliation and daily cashier report queries. Additive; no data change.
BEGIN;
CREATE INDEX IF NOT EXISTS m19_pay_shift ON medicuria_operations.m19_payments(cell_id,facility_id,shift_id) WHERE shift_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS m19_pay_resolved ON medicuria_operations.m19_payments(cell_id,facility_id,resolved_at) WHERE status='CONFIRMED';
CREATE INDEX IF NOT EXISTS m19_refund_shift ON medicuria_operations.m19_refunds(cell_id,facility_id,shift_id) WHERE shift_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS m19_refund_settled ON medicuria_operations.m19_refunds(cell_id,facility_id,settled_at) WHERE status='SETTLED';
CREATE INDEX IF NOT EXISTS m19_shift_opened ON medicuria_operations.m19_shifts(cell_id,facility_id,opened_at);
CREATE INDEX IF NOT EXISTS m19_inv_issued ON medicuria_operations.m19_invoices(cell_id,facility_id,issued_at) WHERE issued_at IS NOT NULL;
COMMIT;
