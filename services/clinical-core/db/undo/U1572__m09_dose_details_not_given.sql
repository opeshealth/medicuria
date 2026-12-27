-- MEDICURIA U1572 - takes V1572 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a dose carries a mark: what the ward manager was told would be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1572 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medication_dose_records IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM medication_dose_records WHERE missing_details IS NOT NULL OR entered_on IS NOT NULL) THEN
  RAISE EXCEPTION 'doses carry the mark of V1572: keep V1572';
 END IF;
END $u$;
DROP TRIGGER a_dose_record_details_stamp ON medication_dose_records;
DROP FUNCTION medication_dose_records_details_stamp();
DROP INDEX medication_dose_records_missing_details_idx;
ALTER TABLE medication_dose_records DROP COLUMN missing_details;
ALTER TABLE medication_dose_records DROP COLUMN entered_on;
COMMIT;
