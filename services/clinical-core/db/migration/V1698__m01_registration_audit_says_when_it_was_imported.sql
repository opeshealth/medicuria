-- MEDICURIA V1698 - M01 (additive): a registration that was brought over from the hospital's former system says so itself.
--  * recorded_at of such a row is the moment the patient was registered in the former system. imported_from names the export it came from and imported_at is
--    the moment it was loaded here, so the audit never passes an imported registration off as one made in Medicuria.
--  * Both are filled or neither is, and a row cannot have been imported before it was recorded. An ordinary registration leaves both empty.
--  * The service can never fill them (restrictive policy in R1698): only the loader, run by the database administrator, does.
-- Record keeping, not a setting. Existing rows are ordinary registrations and stay as they are. Undo: db/undo/U1698.
-- Apply R1698 straight after this file, before the service.
BEGIN;
ALTER TABLE patient_registration_audit ADD COLUMN imported_from text, ADD COLUMN imported_at timestamptz;
ALTER TABLE patient_registration_audit ADD CONSTRAINT patient_registration_audit_import_check CHECK (
 (imported_from IS NULL AND imported_at IS NULL)
 OR (imported_from IS NOT NULL AND imported_at IS NOT NULL AND length(btrim(imported_from)) BETWEEN 1 AND 120 AND imported_at > recorded_at));
COMMENT ON COLUMN patient_registration_audit.imported_from IS 'The export of the former system this registration came from; empty for a registration made in Medicuria';
COMMENT ON COLUMN patient_registration_audit.imported_at IS 'When it was loaded here; recorded_at is then the time of the former system';
COMMIT;
