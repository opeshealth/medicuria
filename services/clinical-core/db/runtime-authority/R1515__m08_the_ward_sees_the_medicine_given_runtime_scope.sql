-- MEDICURIA R1515 (runtime-authority overlay) - the medicine given (V1515) for medicuria_clinical_runtime. Apply straight AFTER V1515.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1515';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION medication_given_product(uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
