-- MEDICURIA M33 -- who may ask for emergency access, by job.
-- ADDITIVE; requires break_glass_v1.sql, m33_screens_v1.sql, job_roles_v1.sql and staff_onboarding_v1.sql. Re-appliable. Seeds nobody.
-- A person added on screen and approved holds a job, not a row of bg_authorities. The jobs that care for patients may ask; the answer is still a
-- short access with a reason, written in the audit and reviewed afterwards by another person. Reviewing is never given by a job: it stays in
-- bg_authorities. Setting per job (m33.emergencyAccess.requestJobs): job_access.may_ask_emergency_access; empty = the default list below.
BEGIN;
ALTER TABLE medicuria_identity.job_access ADD COLUMN IF NOT EXISTS may_ask_emergency_access boolean;

CREATE OR REPLACE FUNCTION medicuria_identity.bg_may_request_by_job(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity AS $$
 SELECT p_cell=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND NOT EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities b WHERE b.cell_id=p_cell AND b.facility_id=p_fac AND b.actor_id=p_actor)
  AND EXISTS(
  SELECT 1 FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.staff_account_people o ON o.cell_id=a.cell_id AND o.facility_id=a.facility_id AND o.subject_id=a.actor_id
   JOIN medicuria_identity.workforce_accounts w ON w.account_id=o.account_id
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE'
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp() AND j.active
    AND w.status='ACTIVE' AND w.expires_at>clock_timestamp()
    AND COALESCE(j.may_ask_emergency_access,j.profile_code IN('JOB_DOCTOR','JOB_SPECIALIST_DOCTOR','JOB_SURGEON','JOB_ANAESTHETIST',
     'JOB_NURSE','JOB_TRIAGE_NURSE','JOB_WARD_MANAGER','JOB_THEATRE_NURSE')))
$$;
REVOKE ALL ON FUNCTION medicuria_identity.bg_may_request_by_job(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.bg_may_request_by_job(uuid,uuid,uuid) TO medicuria_identity_break_glass_runtime;

-- As in break_glass_v1.sql; asking is also allowed by the job of a person who has no row of their own (such a row, also an ended one, decides).
CREATE OR REPLACE FUNCTION medicuria_identity.bg_assert_authority(p_cell uuid,p_fac uuid,p_who uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who AND a.active
    AND a.valid_until>clock_timestamp()
    AND CASE p_cap WHEN 'REQUEST' THEN a.can_request WHEN 'REVIEW' THEN a.can_review ELSE false END) THEN RETURN; END IF;
 IF p_cap='REQUEST' AND medicuria_identity.bg_may_request_by_job(p_cell,p_fac,p_who) THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $$;
COMMIT;
