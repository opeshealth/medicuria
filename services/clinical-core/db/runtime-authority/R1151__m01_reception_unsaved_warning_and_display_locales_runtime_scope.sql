-- MEDICURIA R1151 (runtime-authority overlay) - M01 reception settings, three new columns (V1151). Apply after V1151, only where the restricted
-- runtime role exists. The row policies of R1148 already cover the new columns; this re-states the table grant so the overlay stays complete.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1151';
 END IF;
END $guard$;
GRANT SELECT,INSERT ON patient_reception_settings TO medicuria_clinical_runtime;
COMMIT;
