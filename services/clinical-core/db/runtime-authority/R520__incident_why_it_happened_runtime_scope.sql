-- MEDICURIA R520 (runtime-authority overlay) - incident why_it_happened (V520): no new grants are needed
-- (R514 already grants SELECT/INSERT on incident_reports to medicuria_clinical_runtime; the new column rides
-- those table grants). This overlay exists so the runtime bundle applies V520 and R520 as a pair.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R520';
 END IF;
END $guard$;
COMMIT;
