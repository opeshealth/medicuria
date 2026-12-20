-- MEDICURIA R750 (runtime-authority overlay) - M03 reception "Gone in" mark (V750). Apply AFTER V750.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R750';
 END IF;
END $guard$;
GRANT UPDATE (sent_in_at,sent_in_by) ON consultation_queue_entries TO medicuria_clinical_runtime;
COMMIT;
