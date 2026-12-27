-- MEDICURIA R1516 (runtime-authority overlay) - lifting and raising again of a stop (V1516) for medicuria_clinical_runtime. Apply straight AFTER V1516.
-- The guard of V1516 decides which of these changes are allowed. The event uses the type medication.release.stop_requested, which R063 already allows.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1516';
 END IF;
END $guard$;
GRANT UPDATE (lifted_at,reason_code,requested_by,requested_at) ON medication_release_stops TO medicuria_clinical_runtime;
COMMIT;
