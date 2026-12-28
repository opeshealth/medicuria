-- MEDICURIA M13 V1583 (additive) - the newest version of a prescription is found by index.
-- A prescription without a quantity now stays on the pharmacy's list until it is completed or stopped, however old it is (it used to leave after 7 days).
-- For each one the list asks whether a newer version arrived; without this index that question reads every delivery ever made.
-- The list itself is read through feed_deliveries_without_quantity_idx (V572). No new table, column or grant. Undo: U1583.
BEGIN;
CREATE INDEX feed_deliveries_order_version_idx ON medicuria_pharmacy.feed_deliveries(cell_id, facility_id, order_ref, order_version) WHERE order_ref IS NOT NULL;
COMMIT;
