-- MEDICURIA V1951 (operations-core, additive) - what the worker that tells the pharmacy looks up: the receipts and returns of medicines it has not told yet.
-- The messages are rows of the outbox (STOCK_MEDICINE_SUPPLIED, STOCK_MEDICINE_SENT_BACK), written with the receipt or the return. No stored row changes.
BEGIN;
CREATE INDEX outbox_medicines_to_tell ON medicuria_operations.outbox(cell_id,facility_id,created_at,event_id)
 WHERE published_at IS NULL AND module_id='M22' AND event_type IN ('STOCK_MEDICINE_SUPPLIED','STOCK_MEDICINE_SENT_BACK');
COMMIT;
