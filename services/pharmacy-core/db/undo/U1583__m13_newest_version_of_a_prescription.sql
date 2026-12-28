-- Undo of V1583. The pharmacy service works without the index, only slower.
BEGIN;
DROP INDEX IF EXISTS medicuria_pharmacy.feed_deliveries_order_version_idx;
COMMIT;
