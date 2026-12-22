-- MEDICURIA R1217 (runtime-authority overlay, NOT a schema migration) - M08 allergy status read before signing (V1217).
-- Apply AFTER V1217, as the migration owner. The function runs with the caller's rights, so row-level security on allergy_list_state still applies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1217';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION medication_allergy_status(uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
