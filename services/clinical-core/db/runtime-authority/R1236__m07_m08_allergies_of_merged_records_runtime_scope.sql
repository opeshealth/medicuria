-- MEDICURIA R1236 (runtime-authority overlay, NOT a schema migration) - M07/M08 allergies of merged records (V1236).
-- Apply AFTER V1236, as the migration owner. The functions run with the caller's rights, so row-level security still applies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1236';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION patient_chart_records(uuid) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION patient_record_holder(uuid) TO medicuria_clinical_runtime;
COMMIT;
