-- MEDICURIA R840 (runtime-authority overlay) - M03 emergency care notes, escalation, second opinion (V840). No new table: the V710 policies
-- (R710) already bind every insert to the session's tenant, facility and actor. Re-asserts the least-privilege grant only.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R840';
 END IF;
END $guard$;
GRANT SELECT,INSERT ON emergency_case_events TO medicuria_clinical_runtime;
COMMIT;
