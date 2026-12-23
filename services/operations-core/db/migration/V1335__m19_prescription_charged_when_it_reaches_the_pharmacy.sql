-- M19 V1335: a medicine is on the cashier's desk as soon as its prescription reaches the pharmacy, so an outpatient pays before collecting it
-- (setting medicine_charged_when_prepared = 2, the new default; 1 = when prepared, 0 = when handed over; a hospital's own choice is kept).
-- 1. prescription_ref: the prescription line (pharmacy order_ref) a medicine item belongs to. by_prescription: the item was made from the prescription
--    itself; the supplies of that line then never make a second one.
-- 2. corrected_quantity: how much of a paid item was not supplied after all. Null on a TO_CORRECT item: all of it, as before.
-- Rows stored before this migration are not changed. Rollback: an older service ignores the three columns.
BEGIN;
ALTER TABLE medicuria_operations.m19_billable_items
 ADD COLUMN prescription_ref uuid,
 ADD COLUMN by_prescription boolean NOT NULL DEFAULT false,
 ADD COLUMN corrected_quantity numeric(18,4),
 ADD CONSTRAINT m19_bi_prescription_shape CHECK((prescription_ref IS NULL OR source_kind='DISPENSE') AND (NOT by_prescription OR prescription_ref IS NOT NULL)),
 ADD CONSTRAINT m19_bi_corrected_shape CHECK(corrected_quantity IS NULL OR (cancel_outcome IS NOT DISTINCT FROM 'TO_CORRECT' AND corrected_quantity>0 AND corrected_quantity<=quantity));
CREATE INDEX m19_bi_prescription ON medicuria_operations.m19_billable_items(cell_id,facility_id,prescription_ref) WHERE prescription_ref IS NOT NULL;
COMMIT;
