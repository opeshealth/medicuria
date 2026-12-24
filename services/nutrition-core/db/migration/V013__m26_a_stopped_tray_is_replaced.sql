-- MEDICURIA V013 (M26): a wrong tray is replaced for the same meal. V001 allowed one tray for a meal for ever, so the tray was taken back and no new one
-- could be recorded. One tray that is not back stays the rule; a returned tray no longer blocks the next. Only a stopped meal is given another tray, and
-- the service checks the diet and the allergies again first. The previous version keeps running: it never loads a second tray.
BEGIN;
DO $one$
DECLARE n text;
BEGIN
 SELECT c.conname INTO STRICT n FROM pg_constraint c WHERE c.conrelid='medicuria_nutrition.trays'::regclass AND c.contype='u'
  AND pg_get_constraintdef(c.oid)='UNIQUE (cell_id, facility_id, meal_service_id)';
 EXECUTE format('ALTER TABLE medicuria_nutrition.trays DROP CONSTRAINT %I',n);
END $one$;
CREATE UNIQUE INDEX trays_one_out ON medicuria_nutrition.trays (cell_id,facility_id,meal_service_id) WHERE status <> 'RETURNED';
CREATE INDEX trays_meal ON medicuria_nutrition.trays (cell_id,facility_id,meal_service_id);
COMMIT;
