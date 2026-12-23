-- MEDICURIA R1385 (runtime-authority overlay) - what the roster answered when a handover was decided (V1385). Apply straight AFTER V1385, only where the
-- restricted runtime role exists. The stamps of the rule are written by the database alone and are not granted.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1385';
 END IF;
END $guard$;
GRANT UPDATE (decision_shift_check) ON nursing_handovers, nursing_ward_handovers TO medicuria_clinical_runtime;
COMMIT;
