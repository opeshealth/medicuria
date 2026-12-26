-- MEDICURIA V016 (M26, additive): whether the person who planned a meal may allow it to leave the kitchen is a hospital setting
-- (meal_dispatch_people, 1 by default). A hospital with one dietitian could otherwise send no meal out.
-- The answer is stamped on the batch and the check reads that stamp. The person who cooked the meal is refused in every case.
-- No stored row changes. The earlier service keeps working: it never writes the column.
BEGIN;
ALTER TABLE medicuria_nutrition.production_batches
 ADD COLUMN own_dispatch_allowed boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT dispatch_independent,
 ADD CONSTRAINT dispatch_independent CHECK(dispatch_approved_by IS NULL
  OR (dispatch_approved_by IS DISTINCT FROM prepared_by AND (dispatch_approved_by <> planned_by OR own_dispatch_allowed)));
COMMIT;
