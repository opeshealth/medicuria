-- MEDICURIA R1188 (runtime-authority overlay) - M12 machine on the acquisition (V1188). The new column sits on imaging_acquisitions, whose scoped
-- SELECT/INSERT policies and grants come from R102; this overlay re-states the append-only grants and refuses to run without forced row security.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1188';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='imaging_acquisitions'::regclass AND relrowsecurity AND relforcerowsecurity) THEN
  RAISE EXCEPTION 'row-level security must be forced on imaging_acquisitions';
 END IF;
END $guard$;
GRANT SELECT,INSERT ON imaging_acquisitions TO medicuria_clinical_runtime;
COMMIT;
