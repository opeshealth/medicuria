-- MEDICURIA V012 (M26, additive): how many people a diet order needs is a hospital setting (diet_order_people, 1 by default).
-- The setting that held when the order was approved is stamped on the order, and the check reads that stamp: without it an order
-- still cannot be approved by the person who wrote it. Orders approved before keep "false": their two people stay proven.
-- To take it back by hand: put the V001 check back as NOT VALID and drop the column, after the earlier service runs.
-- No stored row changes. The earlier service keeps working: it never writes the column.
BEGIN;
ALTER TABLE medicuria_nutrition.dietary_orders
 ADD COLUMN own_approval_allowed boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT approver_independent,
 ADD CONSTRAINT approver_independent CHECK(approver_id IS NULL OR approver_id <> prescriber_id OR own_approval_allowed);
COMMIT;
