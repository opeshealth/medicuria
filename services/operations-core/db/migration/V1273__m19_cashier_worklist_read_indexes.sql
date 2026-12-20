-- MEDICURIA V1273: indexes for the cashier worklists (read side only).
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction: each build blocks writes (not reads) to its table until commit; apply in a quiet
-- period. Every index leads with the tenant/cell and facility columns that the row-level security policies add. No table, column, row,
-- constraint, policy or grant is changed. Safe to apply again.
BEGIN;
-- ConsultationFeeService.worklist: source_kind = consultation kind AND occurred_at inside the window, any status, ORDER BY occurred_at,
-- run three times per load (total, not-configured count, page). Existing indexes are partial on status, so the window was a scan.
CREATE INDEX IF NOT EXISTS m19_bi_kind_recent ON medicuria_operations.m19_billable_items (cell_id, facility_id, source_kind, occurred_at, source_ref);
-- BillingService accounts list: ORDER BY created_at DESC, account_id LIMIT ? with an optional status filter.
CREATE INDEX IF NOT EXISTS m19_accounts_recent ON medicuria_operations.m19_accounts (cell_id, facility_id, created_at DESC, account_id);
COMMIT;
