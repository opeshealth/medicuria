-- MEDICURIA R1402 (runtime-authority overlay) - the clinical service reads the two lists that come with Medicuria (V1402). Reading only.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1402';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION safety_shipped_config(text) TO medicuria_clinical_runtime;
COMMIT;
