-- MEDICURIA R614 (runtime-authority overlay) - own activity view (V614). The base tables' policies (R051, R084, R090) already scope reads to the
-- connection's tenant and facility; the view narrows to the connection's actor. Only SELECT is granted.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R614';
 END IF;
END $guard$;
GRANT SELECT ON clinician_own_activity TO medicuria_clinical_runtime;
COMMIT;
