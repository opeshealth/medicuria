-- MEDICURIA R1150 (runtime-authority overlay) - M01 reception settings, two new columns (V1150). Apply after V1150, only where the restricted
-- runtime role exists. The row policies of R1148 already cover the new columns; this re-states the table grant so the overlay stays complete.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1150';
 END IF;
END $guard$;
GRANT SELECT,INSERT ON patient_reception_settings TO medicuria_clinical_runtime;
COMMIT;
