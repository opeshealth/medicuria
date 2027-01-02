-- MEDICURIA R1698 (runtime-authority overlay) - M01, imported registrations (V1698): the runtime role cannot write a registration that claims to be imported.
-- The policy is restrictive: it is added to m01_audit_insert and opens nothing. Apply straight after V1698. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1698';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m01_audit_insert_never_imported ON patient_registration_audit;
CREATE POLICY m01_audit_insert_never_imported ON patient_registration_audit AS RESTRICTIVE FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (imported_from IS NULL AND imported_at IS NULL);
COMMIT;
