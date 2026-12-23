-- MEDICURIA M13 V569 (additive) - the prescriptions the pharmacy did not receive can be seen and sent again (HND-02).
-- feed_deliveries (V005) already keeps why an order was refused, but only identifiers, so nobody could say whose prescription it was.
-- 1. patient_label, product_code: what the pharmacy's own order list shows of a received order (order_feed), written when the delivery is tried.
-- 2. sent_again_by, sent_again_at, sent_again_count: who last sent it again. Each time is also an audit event, in the same transaction.
-- No new grant: R002's grants and scope policy cover the whole table. Rollback: drop the columns; an older service does not write them.
BEGIN;
ALTER TABLE medicuria_pharmacy.feed_deliveries
 ADD COLUMN patient_label varchar(120),
 ADD COLUMN product_code varchar(80),
 ADD COLUMN sent_again_by uuid,
 ADD COLUMN sent_again_at timestamptz,
 ADD COLUMN sent_again_count integer NOT NULL DEFAULT 0 CHECK (sent_again_count >= 0),
 ADD CONSTRAINT feed_deliveries_sent_again CHECK ((sent_again_count = 0) = (sent_again_by IS NULL) AND (sent_again_by IS NULL) = (sent_again_at IS NULL));
CREATE INDEX feed_deliveries_not_received_idx ON medicuria_pharmacy.feed_deliveries(cell_id, facility_id, occurred_at) WHERE status IN ('PENDING','BLOCKED');
COMMIT;
