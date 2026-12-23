-- MEDICURIA R1357 (runtime-authority overlay, NOT a schema migration) - M08 medicine compared with the recorded allergies (V1357).
-- Apply AFTER V1357, as the migration owner. The function holds reference data only, no patient data.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1357';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION medication_allergy_families() TO medicuria_clinical_runtime;
COMMIT;
