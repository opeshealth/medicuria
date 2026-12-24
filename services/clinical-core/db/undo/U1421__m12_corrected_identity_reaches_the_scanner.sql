-- MEDICURIA U1421 - takes V1421 back. Run by a person, never by the migrator. Entries already sent again stay as they are; nothing is lost.
-- The migrator's list (medicuria_migrator.applied) still names V1421 afterwards: remove that line by hand, or it will not be applied again.
BEGIN;
DROP TRIGGER IF EXISTS imaging_worklist_identity_changed ON patient_registration_demographics;
DROP FUNCTION IF EXISTS imaging_worklist_identity_changed();
COMMIT;
