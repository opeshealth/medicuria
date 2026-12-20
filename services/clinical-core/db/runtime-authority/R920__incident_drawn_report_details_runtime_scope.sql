-- MEDICURIA R920 (runtime-authority overlay) - incident drawn report details (V920): no new grants are needed
-- (R514 already grants SELECT/INSERT on incident_reports to medicuria_clinical_runtime; the new columns ride
-- those table grants, and FORCE row-level security on the table is unchanged). Applied as a pair with V920.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R920';
 END IF;
END $guard$;
COMMIT;
