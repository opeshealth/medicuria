-- MEDICURIA M02 V009 - imaging resource kind (modality/room booked for M12 imaging). Additive and authority-free: no grant or policy change.
-- Widens the closed resource_type set by one value. Existing rows and constraints on other columns are untouched.
-- The kind carries no modality vocabulary and no clinical meaning; the DICOM modality code, if any, stays with M12.
BEGIN;
DO $v009$ DECLARE c text;BEGIN
 FOR c IN SELECT conname FROM pg_constraint
   WHERE conrelid='medicuria_schedule.resources'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%resource_type%'
 LOOP EXECUTE format('ALTER TABLE medicuria_schedule.resources DROP CONSTRAINT %I',c);END LOOP;
END $v009$;
ALTER TABLE medicuria_schedule.resources
 ADD CONSTRAINT m02_resource_type_check CHECK(resource_type IN('CLINIC','ROOM','PROVIDER','EQUIPMENT','IMAGING'));
COMMIT;
