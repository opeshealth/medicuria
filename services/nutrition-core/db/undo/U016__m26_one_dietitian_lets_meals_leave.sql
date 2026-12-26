-- MEDICURIA U016 (M26) - takes V016 back. Run by a person, never by the migrator, after the earlier service runs again.
-- NOT VALID: meals that the planner allowed out while the setting was 1 stay as they are; new rows are checked.
-- V016 cannot be run again after this while such meals exist: their stamp is gone. Set own_dispatch_allowed for them first.
BEGIN;
ALTER TABLE medicuria_nutrition.production_batches
 DROP CONSTRAINT dispatch_independent,
 DROP COLUMN own_dispatch_allowed,
 ADD CONSTRAINT dispatch_independent CHECK(dispatch_approved_by IS NULL
  OR (dispatch_approved_by <> planned_by AND dispatch_approved_by IS DISTINCT FROM prepared_by)) NOT VALID;
COMMIT;
