-- Undo of V1573. Swap pharmacy-core and m13-feed-relay back first: the new relay logs PRESCRIBER_NOTICES_STATE_UNAVAILABLE without the column.
BEGIN;
DROP INDEX IF EXISTS medicuria_pharmacy.feed_deliveries_untold_idx;
ALTER TABLE medicuria_pharmacy.feed_deliveries DROP COLUMN IF EXISTS told_attempt;
COMMIT;
