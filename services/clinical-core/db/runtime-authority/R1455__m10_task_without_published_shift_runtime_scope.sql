-- MEDICURIA R1455 (runtime-authority overlay) - what the roster answered when a nursing task was assigned or finished (V1455). Apply straight AFTER V1455,
-- only where the restricted runtime role exists. The stamps of the rule are written by the database alone and are not granted.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1455';
 END IF;
END $guard$;
GRANT UPDATE (assignment_shift_check,outcome_shift_check) ON nursing_tasks TO medicuria_clinical_runtime;
COMMIT;
