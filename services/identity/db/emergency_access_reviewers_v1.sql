-- MEDICURIA M33 -- who reviews emergency access is a choice among the hospital's leaders (owner's decision, 28 December 2026).
-- ADDITIVE; requires access_decisions_v1.sql and emergency_access_settings_v1.sql. Re-appliable. Gives nobody a job and changes no value by itself.
-- Setting m33.emergencyAccess.reviewJobs: the jobs whose holders review an emergency access after it ended. Per job: job_access.may_review_emergency_access.
--   NULL on every job = the hospital has not chosen yet. Then the privacy and audit officer reviews, and the hospital director while the earlier switch
--   m33.emergencyAccess.directorReviews is on (it now starts on, staff-signin V447). So a new hospital always has somebody who can review.
--   Once the hospital has chosen, its list decides and the earlier switch only says whether the director is in the list (staff sign-in keeps the two in step).
-- A person named by two database operators (bg_authorities.can_review) reviews as before, whatever the list says.
-- Never a setting: nobody reviews their own access (review_break_glass, SELF_REVIEW_FORBIDDEN), and a list without one job of this hospital changes
-- nothing, so the review can never be switched off. The choice and its second person are in the sign-in database (admin_settings.emergency_review_jobs, V447).
-- Undo: undo/U_emergency_access_reviewers_v1.sql.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.bg_director_reviews(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply access_decisions_v1.sql first'; END IF;
 IF to_regprocedure('medicuria_identity.emergency_access_in_force(uuid)') IS NULL THEN RAISE EXCEPTION 'apply emergency_access_settings_v1.sql first'; END IF;
END $g$;
ALTER TABLE medicuria_identity.job_access ADD COLUMN IF NOT EXISTS may_review_emergency_access boolean;

-- Has the hospital chosen its list?
CREATE OR REPLACE FUNCTION medicuria_identity.bg_review_jobs_chosen(p_cell uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.job_access j WHERE j.cell_id=p_cell AND j.may_review_emergency_access IS NOT NULL)
$$;
-- Does this job review? The hospital's choice, else the starting list: the privacy and audit officer, and the director while the earlier switch is on.
CREATE OR REPLACE FUNCTION medicuria_identity.bg_job_reviews(p_cell uuid,p_code text,p_chosen boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
 SELECT COALESCE(p_chosen,p_code='JOB_PRIVACY_AUDIT_OFFICER' OR (p_code='JOB_HOSPITAL_DIRECTOR'
  AND COALESCE((SELECT s.director_reviews_emergency FROM medicuria_identity.administration_settings s WHERE s.cell_id=p_cell),true)))
$$;
-- The person holds, now, a job that reviews, and their account is open.
CREATE OR REPLACE FUNCTION medicuria_identity.bg_reviews_by_job(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who AND a.status='ACTIVE'
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp() AND j.active
    AND medicuria_identity.bg_job_reviews(p_cell,j.profile_code,j.may_review_emergency_access))
  AND EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.cell_id=p_cell AND w.facility_id=p_fac AND w.subject_id=p_who
   AND w.status='ACTIVE' AND w.expires_at>clock_timestamp())
$$;
-- The one question every step asks (bg_assert_authority 'REVIEW', emergency_reviewers, read_break_glass_people): is this person a reviewer by the
-- hospital's setting? A holder of a chosen job is. Until the hospital has chosen, the director of the earlier switch also is, as in access_decisions_v1.sql.
CREATE OR REPLACE FUNCTION medicuria_identity.bg_director_reviews(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT medicuria_identity.bg_reviews_by_job(p_cell,p_fac,p_who)
  OR (NOT medicuria_identity.bg_review_jobs_chosen(p_cell)
   AND COALESCE((SELECT director_reviews_emergency FROM medicuria_identity.administration_settings WHERE cell_id=p_cell),true)
   AND (EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who
     AND a.reviews_by_setting AND a.active AND a.valid_until>clock_timestamp())
    OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'identity:emergency_access_overview')))
$$;
ALTER FUNCTION medicuria_identity.bg_director_reviews(uuid,uuid,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp;

-- The jobs that review now, joined with commas; empty when the hospital has none of them.
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_jobs_in_force(p_cell uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT string_agg(DISTINCT j.profile_code,',' ORDER BY j.profile_code) FROM medicuria_identity.job_access j
  WHERE j.cell_id=p_cell AND j.active AND medicuria_identity.bg_job_reviews(p_cell,j.profile_code,j.may_review_emergency_access)),'');
END $$;
-- Called by the sign-in service with the approved list. Says whether anything changed. A list without one job of this hospital changes nothing:
-- somebody must always be able to review.
CREATE OR REPLACE FUNCTION medicuria_identity.set_emergency_review_jobs(p_cell uuid,p_jobs text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_jobs text[]:=string_to_array(regexp_replace(COALESCE(p_jobs,''),'\s','','g'),','); v_rows integer;
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.job_access WHERE cell_id=p_cell AND active AND profile_code=ANY(v_jobs)) THEN RETURN false; END IF;
 UPDATE medicuria_identity.job_access SET may_review_emergency_access=(profile_code=ANY(v_jobs))
  WHERE cell_id=p_cell AND may_review_emergency_access IS DISTINCT FROM (profile_code=ANY(v_jobs));
 GET DIAGNOSTICS v_rows=ROW_COUNT;
 RETURN v_rows>0;
END $$;
-- Would this list make the person a reviewer through a job they hold, which does not review today? Nobody gives the review to themselves, so that
-- person can neither propose nor approve it.
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_jobs_open_own(p_cell uuid,p_who uuid,p_jobs text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 RETURN EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.actor_id=p_who AND a.status='ACTIVE' AND a.ends_at>clock_timestamp()
   AND a.profile_code=ANY(string_to_array(regexp_replace(COALESCE(p_jobs,''),'\s','','g'),','))
   AND NOT a.profile_code=ANY(string_to_array(medicuria_identity.emergency_review_jobs_in_force(p_cell),',')));
END $$;
-- The people of the chosen jobs are told when a review waits and when it is late, like the people named in bg_authorities
-- (break_glass_review_notice_v1.sql, replaced here): a job that reviews and is never told would leave the access unreviewed. Still never the person
-- who used the access, and nobody whose account is suspended or closed.
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_notices(p_cell uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE d record;
BEGIN
 UPDATE medicuria_identity.staff_notices n SET status='NOT_NEEDED' FROM medicuria_identity.break_glass_grants g
  WHERE n.cell_id=p_cell AND n.kind='EMERGENCY_REVIEW' AND n.status='PENDING' AND n.message_id IS NULL
   AND g.cell_id=n.cell_id AND g.grant_id=(n.facts->>'grant')::uuid AND g.review_status<>'PENDING';
 FOR d IN
  SELECT w.*,r.actor_id AS reviewer FROM (
    SELECT q.facility_id,q.grant_id,q.actor_id,q.review_deadline,CASE WHEN q.overdue THEN 'LATE' ELSE 'DUE' END AS stage,
     CASE WHEN q.overdue THEN md5('emergency-review-late|'||q.grant_id)::uuid ELSE q.grant_id END AS event
    FROM medicuria_identity.break_glass_review_queue q WHERE q.cell_id=p_cell AND q.review_status='PENDING' AND NOT q.currently_active) w
  JOIN LATERAL (
    SELECT b.actor_id FROM medicuria_identity.bg_authorities b WHERE b.cell_id=p_cell AND b.facility_id=w.facility_id AND b.can_review AND b.active
     AND b.valid_until>clock_timestamp()
    UNION
    SELECT a.actor_id FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
     WHERE a.cell_id=p_cell AND a.facility_id=w.facility_id AND a.status='ACTIVE' AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()
      AND j.active AND medicuria_identity.bg_job_reviews(p_cell,j.profile_code,j.may_review_emergency_access)) r ON r.actor_id<>w.actor_id
  WHERE NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_notices n WHERE n.event_id=w.event AND n.recipient=r.actor_id)
   AND NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts a WHERE a.cell_id=p_cell AND a.facility_id=w.facility_id AND a.subject_id=r.actor_id
     AND (a.status<>'ACTIVE' OR a.expires_at<=clock_timestamp()))
 LOOP
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(d.event,p_cell,d.facility_id,'EMERGENCY_REVIEW_'||d.stage,d.grant_id,jsonb_build_object('grantId',d.grant_id)) ON CONFLICT(event_id) DO NOTHING;
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   VALUES(d.event,p_cell,d.facility_id,NULL,'EMERGENCY_REVIEW',d.reviewer,d.actor_id,jsonb_build_object('request',d.stage,'grant',d.grant_id,
    'person',medicuria_identity.staff_person_name(p_cell,d.facility_id,d.actor_id),'deadline',to_char(d.review_deadline AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')))
   ON CONFLICT(event_id,recipient) DO NOTHING;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.bg_review_jobs_chosen(uuid),medicuria_identity.bg_job_reviews(uuid,text,boolean),medicuria_identity.bg_reviews_by_job(uuid,uuid,uuid),
 medicuria_identity.emergency_review_jobs_in_force(uuid),medicuria_identity.set_emergency_review_jobs(uuid,text),medicuria_identity.emergency_review_jobs_open_own(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.emergency_review_jobs_in_force(uuid),medicuria_identity.set_emergency_review_jobs(uuid,text),
 medicuria_identity.emergency_review_jobs_open_own(uuid,uuid,text) TO medicuria_identity_m33_screens_runtime;
COMMIT;
