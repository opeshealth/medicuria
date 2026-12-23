-- MEDICURIA M13 V572 (additive) - a prescription without a quantity to give is not lost between the doctor and the cashier.
-- The link skips such a prescription (nothing can be counted out or charged). patient_ref lets the pharmacy and the cashier say whose it is; the
-- name (patient_label) and the medicine (product_code) are kept since V569. When the doctor writes the quantity, the new version arrives as any other.
-- No new grant for the pharmacy: R002 covers the whole table. The cashier's read-only login gets its columns in operations pharmacy__m19_capture.sql.
BEGIN;
ALTER TABLE medicuria_pharmacy.feed_deliveries ADD COLUMN patient_ref uuid;
CREATE INDEX feed_deliveries_without_quantity_idx ON medicuria_pharmacy.feed_deliveries(cell_id, facility_id, occurred_at) WHERE status = 'SKIPPED' AND last_error = 'NO_DISPENSE_QUANTITY';
COMMIT;
