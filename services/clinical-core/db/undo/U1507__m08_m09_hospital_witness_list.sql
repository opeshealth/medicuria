-- MEDICURIA U1507 - takes V1507 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again. That version also works
-- with V1507 in place, so this is needed only to remove it. It stops when the hospital chose its own list: that decision and its history stay.
-- The migrator's list (medicuria_migrator.applied) still names V1507 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medication_witness_lists, medication_dose_checks, medication_dose_records IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM medication_witness_lists) THEN RAISE EXCEPTION 'the hospital chose its own witness list: keep V1507'; END IF;
END $u$;
DROP TRIGGER medication_dose_records_list_guard ON medication_dose_records;
DROP FUNCTION medication_dose_records_list_guard();
DROP TRIGGER a_dose_check_list_stamp ON medication_dose_checks;
DROP FUNCTION medication_dose_checks_list_stamp();
ALTER TABLE medication_dose_checks DROP COLUMN hospital_witness_list;
DROP FUNCTION medication_dose_on_witness_list(uuid,uuid);
DROP FUNCTION medication_name_on_witness_list(uuid,uuid,text);
DROP POLICY IF EXISTS m08_witness_list_outbox_insert ON clinical_outbox;
DROP TABLE medication_witness_lists;
DROP FUNCTION medication_witness_words_valid(text[]);
DROP FUNCTION medication_witness_words_default();
COMMIT;
