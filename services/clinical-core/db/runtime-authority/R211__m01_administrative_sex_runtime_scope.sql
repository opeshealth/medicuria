-- MEDICURIA R211 (runtime-authority overlay) - M01 administrative sex. Apply after V211, only where the restricted runtime role exists.
-- INSERT and SELECT are table grants already (R001, R003); a demographic update or correction may also change this one column.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R211';
 END IF;
END $guard$;
GRANT UPDATE (administrative_sex) ON patient_registration_demographics TO medicuria_clinical_runtime;
COMMIT;
