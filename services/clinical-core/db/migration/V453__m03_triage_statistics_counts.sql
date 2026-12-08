-- MEDICURIA V453 - M03 triage: facility statistics as COUNTS ONLY. Additive, authority-free (the EXECUTE grant is in db/runtime-authority/R453).
-- The triage event log (V017-V019) is readable by the runtime role one patient at a time (R035), which is right for care and wrong for a
-- facility return ("how many triage assessments were signed this month"). Widening that row policy would let the runtime role read which
-- patient had which triage step, so the policy is NOT touched. This function is the only facility-wide path and it returns no row of the log:
-- for five named operations it returns the number of events and the number of distinct cases in a period. No patient, case, actor, command,
-- digest or timestamp leaves it.
-- Scope: the transaction-local app.tenant_id / app.facility_id that the server binds from the verified identity. They are read inside the
-- function and are not arguments, so a caller cannot ask for another tenant or facility. An unbound scope is refused.
-- Period: at least 23 hours (one local day across a clock change) and at most 367 days, so the count cannot be narrowed to single moments.
-- SECURITY DEFINER: it runs as its owner, the migration owner, which reads these FORCE ROW LEVEL SECURITY tables (R453 refuses to grant
-- unless the owner can). search_path is pinned and every object is schema-qualified.
-- Rollback: DROP FUNCTION public.m03_triage_statistics_counts(timestamptz, timestamptz); DROP INDEX medicuria_triage_events_facility_time;
CREATE INDEX medicuria_triage_events_facility_time ON medicuria_triage_secure_events_quarantine (tenant_id, facility_id, occurred_at);
CREATE FUNCTION public.m03_triage_statistics_counts(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (operation text, events bigint, cases bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $counts$
DECLARE
 t uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
 f uuid := NULLIF(current_setting('app.facility_id', true), '')::uuid;
BEGIN
 IF t IS NULL OR f IS NULL THEN
  RAISE EXCEPTION 'triage statistics need a bound tenant and facility' USING ERRCODE = '42501';
 END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_to - p_from < interval '23 hours' OR p_to - p_from > interval '8808 hours' THEN
  RAISE EXCEPTION 'triage statistics period must be between 23 hours and 367 days' USING ERRCODE = '22023';
 END IF;
 RETURN QUERY
  SELECT e.operation::text, count(*)::bigint, count(DISTINCT e.case_id)::bigint
  FROM public.medicuria_triage_secure_events_quarantine e
  WHERE e.tenant_id = t AND e.facility_id = f AND e.occurred_at >= p_from AND e.occurred_at < p_to
   AND e.operation IN ('ARRIVAL','ASSESSMENT_BEGIN','ASSESSMENT_ATTEST','CLINICIAN_PRIORITY_SET','TRIAGE_CLOSED')
  GROUP BY e.operation;
END
$counts$;
-- Functions are executable by PUBLIC unless revoked. Nobody may call this until R453 names the runtime role.
REVOKE ALL ON FUNCTION public.m03_triage_statistics_counts(timestamptz, timestamptz) FROM PUBLIC;
