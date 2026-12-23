-- MEDICURIA R1238 (runtime-authority overlay, NOT a schema migration) - M03: a paused patient who is back is marked on the ticket (V1238).
-- Apply AFTER V1238, as the migration owner. return_of and return_to are written only with a new ticket (table grant of R421).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1238';
 END IF;
END $guard$;
GRANT UPDATE (returned_at) ON consultation_queue_entries TO medicuria_clinical_runtime;
COMMIT;
