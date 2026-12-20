-- MEDICURIA R1169 (runtime-authority overlay) - M03 emergency hand-offs (V1169). Apply AFTER V1169, R710, R711 and R844. V1169 adds columns to
-- emergency_case_events, emergency_settings and emergency_settings_proposals; the R710/R711/R844 table grants and row policies cover them. This
-- overlay only re-states the append-only grants (SELECT and INSERT, never UPDATE or DELETE) and refuses to run when row security is not forced.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1169';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_class WHERE oid IN ('emergency_case_events'::regclass,'emergency_settings'::regclass,'emergency_settings_proposals'::regclass)
   AND NOT (relrowsecurity AND relforcerowsecurity)) THEN
  RAISE EXCEPTION 'row-level security must be forced on the emergency tables';
 END IF;
END $guard$;
GRANT SELECT,INSERT ON emergency_case_events TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON emergency_settings TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON emergency_settings_proposals TO medicuria_clinical_runtime;
COMMIT;
