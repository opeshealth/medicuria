-- MEDICURIA U013 (M26) - takes V013 back. Run by a person, never by the migrator, after the earlier service runs again. It stops with an error when a
-- meal already has two trays: those records are facts and are not deleted, so V013 then stays (the earlier service works with it).
BEGIN;
ALTER TABLE medicuria_nutrition.trays ADD CONSTRAINT trays_cell_id_facility_id_meal_service_id_key UNIQUE (cell_id,facility_id,meal_service_id);
DROP INDEX medicuria_nutrition.trays_one_out;
DROP INDEX medicuria_nutrition.trays_meal;
COMMIT;
