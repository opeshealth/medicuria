-- MEDICURIA U1700 - takes V1700 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It refuses while a plan holds a longer list of medicines: that list is patient history and is not shortened.
-- The migrator's list (medicuria_migrator.applied) still names V1700 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DO $keep$ BEGIN
 IF EXISTS (SELECT 1 FROM adt_discharge_plan_lines WHERE length(medicines) > 2000) THEN RAISE EXCEPTION 'U1700 stopped: a discharge plan holds more than 2000 characters of medicines'; END IF;
END $keep$;
ALTER TABLE adt_discharge_plan_lines DROP CONSTRAINT adt_discharge_plan_lines_medicines_check;
ALTER TABLE adt_discharge_plan_lines ADD CONSTRAINT adt_discharge_plan_lines_medicines_check CHECK (length(medicines) <= 2000);
COMMIT;
