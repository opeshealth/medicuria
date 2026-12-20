-- MEDICURIA V563: index for the pharmacy dispensing queue and the handover reports.
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction: each build blocks writes (not reads) to its table until commit; apply in a quiet
-- period. Every index leads with the tenant/cell and facility columns that the row-level security policies add. No table, column, row,
-- constraint, policy or grant is changed. Safe to apply again.
BEGIN;
-- DispenseService queue: order_feed WHERE status='ACTIVE' ORDER BY updated_at LIMIT 200; only the primary key existed, so every load
-- scanned and sorted all orders ever received.
CREATE INDEX IF NOT EXISTS order_feed_active_queue ON medicuria_pharmacy.order_feed (cell_id, facility_id, updated_at) WHERE status = 'ACTIVE';
-- ReportsService: handovers by occurred_at window (dashboard by product, by day, last 7 days).
CREATE INDEX IF NOT EXISTS handovers_occurred ON medicuria_pharmacy.handovers (cell_id, facility_id, occurred_at);
COMMIT;
