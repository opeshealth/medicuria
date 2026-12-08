-- MEDICURIA V455 - M03 consultation queue: calls and unanswered calls as COUNTS ONLY. Additive, authority-free (the EXECUTE grant is in
-- db/runtime-authority/R455).
-- A missed call puts the ticket back to waiting and leaves no mark on the queue entry; the only record of it is the append-only
-- consultation_audit row 'queue.no_answer' (V421). The runtime role may INSERT into that audit and may not read it (R421), which is right:
-- the audit names the actor and may carry a reason typed by staff. That grant is NOT touched. This function is the only facility-wide path
-- and it returns no row of the audit: for two named actions it returns the number of events and the number of distinct queue entries in a
-- period. No patient, entry, actor, reason or timestamp leaves it.
-- Scope: the transaction-local app.tenant_id / app.facility_id that the server binds from the verified identity. They are read inside the
-- function and are not arguments, so a caller cannot ask for another tenant or facility. An unbound scope is refused.
-- Period: at least 23 hours (one local day across a clock change) and at most 367 days, so the count cannot be narrowed to single moments.
-- SECURITY DEFINER: it runs as its owner, the migration owner, which reads this FORCE ROW LEVEL SECURITY table (R455 refuses to grant
-- unless the owner can). search_path is pinned and every object is schema-qualified.
-- Rollback: DROP FUNCTION public.m03_consultation_call_statistics_counts(timestamptz, timestamptz); DROP INDEX consultation_audit_facility_time;
CREATE INDEX consultation_audit_facility_time ON consultation_audit (tenant_id, facility_id, occurred_at);
CREATE FUNCTION public.m03_consultation_call_statistics_counts(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (action text, events bigint, entries bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $counts$
DECLARE
 t uuid := NULLIF(current_setting('app.tenant_id', true), '')::uuid;
 f uuid := NULLIF(current_setting('app.facility_id', true), '')::uuid;
BEGIN
 IF t IS NULL OR f IS NULL THEN
  RAISE EXCEPTION 'consultation call statistics need a bound tenant and facility' USING ERRCODE = '42501';
 END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_to - p_from < interval '23 hours' OR p_to - p_from > interval '8808 hours' THEN
  RAISE EXCEPTION 'consultation call statistics period must be between 23 hours and 367 days' USING ERRCODE = '22023';
 END IF;
 RETURN QUERY
  SELECT a.action::text, count(*)::bigint, count(DISTINCT a.subject_id)::bigint
  FROM public.consultation_audit a
  WHERE a.tenant_id = t AND a.facility_id = f AND a.occurred_at >= p_from AND a.occurred_at < p_to
   AND a.action IN ('queue.call','queue.no_answer')
  GROUP BY a.action;
END
$counts$;
REVOKE ALL ON FUNCTION public.m03_consultation_call_statistics_counts(timestamptz, timestamptz) FROM PUBLIC;
