-- Undo of services/identity/db/picked_jobs_v1.sql. Put the earlier pharmacy-core back first: without any_pharmacy_job_held it refuses a pick of jobs (503).
-- Without audit_pick_held the audit service refuses a pick of jobs the same way (503); BY_RIGHT can still be saved.
-- The copy of the picks goes; the picks themselves stay with their services. Notices already written keep their kind and stay readable.
BEGIN;
DROP FUNCTION IF EXISTS medicuria_identity.picked_job_notices(uuid,date);
DROP FUNCTION IF EXISTS medicuria_identity.picks_left_without(uuid,uuid,uuid,text,text);
DROP FUNCTION IF EXISTS medicuria_identity.note_audit_pick(uuid,uuid,text[]);
DROP FUNCTION IF EXISTS medicuria_identity.audit_pick_held(uuid,uuid,text[]);
DROP FUNCTION IF EXISTS medicuria_identity.note_picked_jobs(uuid,uuid,text,jsonb);
DROP FUNCTION IF EXISTS medicuria_identity.any_pharmacy_job_held(uuid,uuid,text[]);
DROP FUNCTION IF EXISTS medicuria_identity.pick_held(uuid,uuid,text,text[],uuid);
DROP FUNCTION IF EXISTS medicuria_identity.pick_jobs_of(uuid,uuid,text,uuid);
DROP FUNCTION IF EXISTS medicuria_identity.picked_job_names();
DROP TABLE IF EXISTS medicuria_identity.picked_jobs;
-- The function of emergency_access_reviewers_v1.sql again.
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
COMMIT;
