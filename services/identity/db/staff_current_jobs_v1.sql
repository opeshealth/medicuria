-- MEDICURIA M33 additive: the jobs a person holds right now, for the sign-in issuer (claim medicuria_jobs in the pharmacy and the clinical token).
-- Apply after staff_onboarding_v1.sql, as the same owner. Safe to apply again. Changes no table and writes nothing.
-- Undo: services/identity/undo/U_staff_current_jobs_v1.sql
--
-- The same jobs the rights come from (staff_audience_rights): approved, running by their dates, and neither the job nor its profile switched off.
-- A job given for some days, the hospital director's too, is named from its first moment to its last and not after. An acting director named in
-- the director office (operations gov_delegations) is no job assignment and is not in this database, so it is not named here.
-- Codes only: no name, no department, no dates. NULL or no row means no job.
--
-- any_job_held answers yes or no for a service that reads the grant feed: does anybody with an active account hold one of these jobs now? It asks the
-- function above for each person, so both always mean the same by "holds". clinical-core asks it before a hospital picks who may validate laboratory
-- results (lab.validatorJobs), so that nobody picks jobs that nobody holds.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.staff_audience_rights(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;
CREATE OR REPLACE FUNCTION medicuria_identity.staff_current_jobs(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_jobs text[];
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF p_cell IS NULL OR p_fac IS NULL OR p_actor IS NULL THEN RETURN NULL; END IF;
 SELECT array_agg(DISTINCT a.profile_code::text ORDER BY a.profile_code::text) INTO v_jobs
  FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
   AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp();
 RETURN v_jobs;
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_current_jobs(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.staff_current_jobs(uuid,uuid,uuid) TO medicuria_identity_m33_screens_runtime;
CREATE OR REPLACE FUNCTION medicuria_identity.any_job_held(p_cell uuid,p_fac uuid,p_jobs text[]) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 RETURN EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id)
  WHERE o.cell_id=p_cell AND o.facility_id=p_fac AND w.status='ACTIVE' AND w.expires_at>clock_timestamp()
   AND COALESCE(medicuria_identity.staff_current_jobs(p_cell,p_fac,o.subject_id)&&p_jobs,false));
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.any_job_held(uuid,uuid,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.any_job_held(uuid,uuid,text[]) TO medicuria_identity_grant_feed_reader;
COMMIT;
