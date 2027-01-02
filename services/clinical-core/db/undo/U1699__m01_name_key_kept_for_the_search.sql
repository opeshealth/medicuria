-- MEDICURIA U1699 - takes V1699 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again (this one reads the column).
-- Nothing of the patient is lost: the key is worked out from the name.
-- The migrator's list (medicuria_migrator.applied) still names V1699 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
ALTER TABLE patient_registration_demographics DROP COLUMN name_key;
COMMIT;
