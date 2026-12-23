-- MEDICURIA M33 -- the people who review emergency accesses are told when a review waits, and again when it is late.
-- ADDITIVE; requires break_glass_review_delay_v1.sql and staff_administrator_authority_v1.sql. Re-appliable. Seeds nobody.
-- An access that has ended waits for its review: each person who holds the review right in bg_authorities now gets one message (staff_notices, kind
-- EMERGENCY_REVIEW, request DUE), and one more when the deadline of break_glass_review_queue has passed (request LATE). Never the person who used the
-- access, and nobody whose account is suspended or closed. The message names that person and the deadline: no reason, no patient, no record.
-- The messages are made when the sign-in service asks for what is due (staff_notices_lease), each once per access, stage and person. Reviewing never
-- depends on them. An access reviewed before its message was sent is not announced.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.bg_review_delays') IS NULL THEN RAISE EXCEPTION 'apply break_glass_review_delay_v1.sql first'; END IF;
 IF to_regclass('medicuria_identity.staff_notices') IS NULL THEN RAISE EXCEPTION 'apply staff_administrator_authority_v1.sql first'; END IF;
END $g$;
ALTER TABLE medicuria_identity.staff_notices ALTER COLUMN kind TYPE varchar(24);
-- ACCESS_REVIEW is of administration_settings_v1.sql: this file runs again at every update, and must accept the messages written since.
ALTER TABLE medicuria_identity.staff_notices DROP CONSTRAINT IF EXISTS staff_notices_kind_check;
ALTER TABLE medicuria_identity.staff_notices ADD CONSTRAINT staff_notices_kind_check CHECK(kind IN('REQUEST','DECISION','ENDED','EMERGENCY_REVIEW','ACCESS_REVIEW'));
-- Every other message is about a staff account; this one is about an emergency access.
ALTER TABLE medicuria_identity.staff_notices ALTER COLUMN account_id DROP NOT NULL;
ALTER TABLE medicuria_identity.staff_notices DROP CONSTRAINT IF EXISTS staff_notices_about_an_account;
ALTER TABLE medicuria_identity.staff_notices ADD CONSTRAINT staff_notices_about_an_account CHECK(account_id IS NOT NULL OR kind IN('EMERGENCY_REVIEW','ACCESS_REVIEW'));

-- INTERNAL, called by staff_notices_lease in its transaction.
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

-- As in staff_administrator_authority_v1.sql, with the reviews that wait; those of several people for one reviewer become one message.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_notices_lease(p_cell uuid,p_limit integer,p_lease integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_ids uuid[];
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33notices:'||p_cell::text,0));
 PERFORM medicuria_identity.emergency_review_notices(p_cell);
 UPDATE medicuria_identity.staff_notices n SET message_id=g.first FROM (
   SELECT notice_id,first_value(notice_id) OVER (PARTITION BY facility_id,recipient,CASE WHEN kind<>'EMERGENCY_REVIEW' THEN sender END,kind,facts->>'request',
     CASE WHEN facts->>'outcome' IN('REFUSED','ENDED') THEN notice_id END
     ORDER BY created_at,notice_id) AS first FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND message_id IS NULL) g
  WHERE g.notice_id=n.notice_id;
 SELECT array_agg(m) INTO v_ids FROM (SELECT message_id AS m FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND next_attempt_at<=clock_timestamp()
  GROUP BY message_id ORDER BY min(created_at) LIMIT LEAST(GREATEST(p_limit,1),100)) x;
 UPDATE medicuria_identity.staff_notices SET next_attempt_at=clock_timestamp()+make_interval(secs=>p_lease) WHERE cell_id=p_cell AND message_id=ANY(v_ids);
 RETURN COALESCE((SELECT jsonb_agg(m.o) FROM (SELECT jsonb_build_object('message',message_id,'facility',min(facility_id::text),'recipient',min(recipient::text),'kind',min(kind),
   'account',min(account_id::text),'count',count(*),'facts',(jsonb_agg(facts ORDER BY created_at,notice_id))) AS o
  FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND message_id=ANY(v_ids) GROUP BY message_id) m),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.emergency_review_notices(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.staff_notices_lease(uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.staff_notices_lease(uuid,integer,integer) TO medicuria_identity_m33_screens_runtime;
COMMIT;
