-- MEDICURIA U1698 - takes V1698 and R1698 back. Run by a person, never by the migrator.
-- It refuses while an imported registration exists: without these columns the audit would pass it off as one made in Medicuria.
-- The migrator's list (medicuria_migrator.applied) still names V1698 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DO $keep$ BEGIN
 IF EXISTS (SELECT 1 FROM patient_registration_audit WHERE imported_at IS NOT NULL) THEN RAISE EXCEPTION 'imported registrations exist: the mark is not removed'; END IF;
END $keep$;
DROP POLICY IF EXISTS m01_audit_insert_never_imported ON patient_registration_audit;
ALTER TABLE patient_registration_audit DROP CONSTRAINT patient_registration_audit_import_check, DROP COLUMN imported_from, DROP COLUMN imported_at;
COMMIT;
