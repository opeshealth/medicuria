-- Takes emergency_access_reviewers_v1.sql back: the review follows the earlier switch again (the director while m33.emergencyAccess.directorReviews is
-- on), and the people named in bg_authorities. The chosen jobs stay written on job_access and are no longer read. Before running it, make sure the
-- director's switch is on or a reviewer is named in bg_authorities: every emergency access must still have somebody who can review it.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_identity.bg_director_reviews(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT COALESCE((SELECT director_reviews_emergency FROM medicuria_identity.administration_settings WHERE cell_id=p_cell),false)
  AND (EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who
    AND a.reviews_by_setting AND a.active AND a.valid_until>clock_timestamp())
   OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'identity:emergency_access_overview'))
$$;
ALTER FUNCTION medicuria_identity.bg_director_reviews(uuid,uuid,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp;
-- The messages go again to the people named in bg_authorities only (break_glass_review_notice_v1.sql).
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
  JOIN medicuria_identity.bg_authorities r ON r.cell_id=p_cell AND r.facility_id=w.facility_id AND r.can_review AND r.active
   AND r.valid_until>clock_timestamp() AND r.actor_id<>w.actor_id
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
DROP FUNCTION IF EXISTS medicuria_identity.emergency_review_jobs_open_own(uuid,uuid,text),medicuria_identity.set_emergency_review_jobs(uuid,text),
 medicuria_identity.emergency_review_jobs_in_force(uuid),medicuria_identity.bg_reviews_by_job(uuid,uuid,uuid),medicuria_identity.bg_job_reviews(uuid,text,boolean),
 medicuria_identity.bg_review_jobs_chosen(uuid);
COMMIT;
