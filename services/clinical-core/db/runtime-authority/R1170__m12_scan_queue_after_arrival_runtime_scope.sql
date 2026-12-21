-- MEDICURIA R1170 (runtime-authority overlay) - M12 scan queue rule (V1170). The new column sits on imaging_settings, whose scoped SELECT/INSERT
-- policies and grants come from R509; this overlay re-states the append-only grants and refuses to run without forced row security. Apply AFTER V1170 and R509.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1170';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='imaging_settings'::regclass AND relrowsecurity AND relforcerowsecurity) THEN
  RAISE EXCEPTION 'row-level security must be forced on imaging_settings';
 END IF;
END $guard$;
GRANT SELECT,INSERT ON imaging_settings TO medicuria_clinical_runtime;
COMMIT;
