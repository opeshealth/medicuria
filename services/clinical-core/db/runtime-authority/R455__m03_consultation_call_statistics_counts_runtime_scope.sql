-- MEDICURIA R455 (runtime-authority overlay, NOT a schema migration) - M03 consultation call statistics counts (V455) for medicuria_clinical_runtime.
-- Apply AFTER V455, as the migration owner. EXECUTE on one function only: no table grant and no row policy is added or changed, so the
-- consultation audit stays unreadable to the runtime role (R421). The function returns counts for the bound tenant and facility and nothing else.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R455';
 END IF;
 -- The consultation audit has FORCE ROW LEVEL SECURITY and no policy for the owner: an owner that cannot read it would make every count a silent zero.
 IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
   WHERE p.oid='public.m03_consultation_call_statistics_counts(timestamptz,timestamptz)'::regprocedure AND p.prosecdef AND (r.rolbypassrls OR r.rolsuper)) THEN
  RAISE EXCEPTION 'm03_consultation_call_statistics_counts must be SECURITY DEFINER and owned by the migration owner that reads the consultation audit';
 END IF;
END $guard$;
REVOKE ALL ON FUNCTION public.m03_consultation_call_statistics_counts(timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.m03_consultation_call_statistics_counts(timestamptz,timestamptz) TO medicuria_clinical_runtime;
COMMIT;
