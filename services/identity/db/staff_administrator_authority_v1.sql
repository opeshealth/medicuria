-- MEDICURIA M33 additive: an approved IT administrator can really do the job. Apply after staff_leaving_v1.sql, as the same non-superuser
-- owner role. Safe to apply again. It names nobody and writes no authority row.
--
-- Before this file only the installed accounts had rows in m33_authorities and admin_authorities: a real person whom Human Resources approved
-- as IT administrator was refused when adding a staff account, and no administrator could end a job.
--
-- 1. The authority to prepare (ONBOARD: staff accounts and their one-time passwords; REQUEST: propose a job) also comes from a running approved
--    job with that right, while the person's own account is open. It ends with the job, at once. Never derived: VERIFY, APPROVE, REVOKE and the
--    others. Those stay with the installed rows, so nobody grants alone.
-- 2. end_staff_job: whoever may prepare staff accounts may end a job, with a reason, never their own. The wider REVOKE right is not given.
-- 3. Human Resources hear that a job was ended, with who did it and why (staff_notices, kind ENDED), in the same transaction.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.staff_notices') IS NULL THEN RAISE EXCEPTION 'apply staff_account_approval_v1.sql first'; END IF;
END $g$;

-- Does a running approved job give this person this right? The person must have an open staff account; without one the answer is no.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_job_authority(p_cell uuid,p_fac uuid,p_who uuid,p_permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
 SELECT COALESCE(p_permission=ANY(medicuria_identity.assignment_permissions(p_cell,p_fac,p_who)),false)
  AND EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.cell_id=p_cell AND w.facility_id=p_fac AND w.subject_id=p_who
   AND w.status='ACTIVE' AND w.expires_at>clock_timestamp())
$$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_job_authority(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.staff_job_authority(uuid,uuid,uuid,text) TO medicuria_identity_m33_screens_runtime, medicuria_identity_admin_runtime;

CREATE OR REPLACE FUNCTION medicuria_identity.m33s_authority(p_cell uuid,p_fac uuid,p_who uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who AND a.active AND a.valid_until>clock_timestamp()
   AND CASE p_cap WHEN 'ONBOARD' THEN a.can_onboard WHEN 'VERIFY' THEN a.can_verify
    WHEN 'PRIV_REQUEST' THEN a.can_request_privilege WHEN 'PRIV_APPROVE' THEN a.can_approve_privilege
    WHEN 'SESSION_REVOKE' THEN a.can_revoke_session ELSE false END) THEN RETURN; END IF;
 IF p_cap='ONBOARD' AND medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:account_onboard') THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.assert_authority(p_cell uuid,p_fac uuid,p_admin uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.admin_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_admin AND a.active
    AND a.valid_until>clock_timestamp()
    AND CASE p_cap WHEN 'REQUEST' THEN a.can_request WHEN 'APPROVE' THEN a.can_approve
         WHEN 'REVOKE' THEN a.can_revoke ELSE false END) THEN RETURN; END IF;
 IF p_cap='REQUEST' AND medicuria_identity.staff_job_authority(p_cell,p_fac,p_admin,'m33:grant_request') THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $$;

-- Who may read the requests: as before, and whoever prepares staff accounts through their job.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_request_reader(p_cell uuid,p_fac uuid,p_by uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_by
   AND a.active AND a.valid_until>clock_timestamp() AND (a.can_onboard OR a.can_verify))
  OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_by,'m33:account_onboard') THEN RETURN true; END IF;
 IF medicuria_identity.staff_may_approve(p_cell,p_fac,p_by,'HUMAN_RESOURCES') THEN RETURN false; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:REGISTER' USING ERRCODE='42501';
END $$;

-- End one job now. What end_assignment does, for a person who may prepare staff accounts or who holds the REVOKE authority.
CREATE OR REPLACE FUNCTION medicuria_identity.end_staff_job(p_cmd uuid,p_cell uuid,p_fac uuid,p_assignment uuid,p_by uuid,p_reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE a medicuria_identity.staff_assignments; prev text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 -- Before the replay, so a repeated command answers nobody without the authority.
 BEGIN PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'ONBOARD');
 EXCEPTION WHEN insufficient_privilege THEN PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_by,'REVOKE'); END;
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'STAFF_JOB_END');
 IF prev IS NOT NULL THEN PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_assignment); RETURN prev; END IF;
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT s.* INTO a FROM medicuria_identity.staff_assignments s JOIN medicuria_identity.staff_account_people o ON o.cell_id=s.cell_id AND o.subject_id=s.actor_id
  WHERE s.assignment_id=p_assignment AND s.cell_id=p_cell AND s.facility_id=p_fac FOR UPDATE OF s;
 IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF a.actor_id=p_by THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF a.status<>'ACTIVE' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.staff_assignments SET status='ENDED',ended_by=p_by,ended_at=clock_timestamp() WHERE assignment_id=p_assignment;
 PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REVOKED',p_assignment,p_fac,a.actor_id,p_by);
 PERFORM medicuria_identity.rebuild_assignment_grant(p_cell,p_fac,a.actor_id,p_by);
 RETURN medicuria_identity.staff_command_done(p_cell,p_fac,p_cmd,'STAFF_JOB_END',p_assignment,'ENDED '||a.actor_id,'STAFF_JOB_ENDED',p_by,
  jsonb_build_object('subjectId',a.actor_id,'assignmentId',p_assignment,'reason',btrim(p_reason)));
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.end_staff_job(uuid,uuid,uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.end_staff_job(uuid,uuid,uuid,uuid,uuid,text) TO medicuria_identity_m33_screens_runtime;

-- EMERGENCY_REVIEW is of break_glass_review_notice_v1.sql, ACCESS_REVIEW of administration_settings_v1.sql: this file runs again at every update, and must accept the messages written since.
ALTER TABLE medicuria_identity.staff_notices DROP CONSTRAINT IF EXISTS staff_notices_kind_check;
ALTER TABLE medicuria_identity.staff_notices ADD CONSTRAINT staff_notices_kind_check CHECK(kind IN('REQUEST','DECISION','ENDED','EMERGENCY_REVIEW','ACCESS_REVIEW'));

-- INTERNAL, called by staff_command_done in the transaction of the request or decision: one row per person to tell.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_notify(p_cell uuid,p_fac uuid,p_event uuid,p_type text,p_by uuid,p_payload jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE o medicuria_identity.staff_account_people; v_job uuid; v_maker uuid; v_kind text; v_facts jsonb;
BEGIN
 IF p_type NOT IN('STAFF_ACCOUNT_CREATED','STAFF_JOB_PROPOSED','STAFF_ACCOUNT_APPROVED','STAFF_ACCOUNT_REFUSED','STAFF_JOB_APPROVED','STAFF_JOB_REFUSED','STAFF_JOB_ENDED') THEN RETURN; END IF;
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND subject_id=(p_payload->>'subjectId')::uuid;
 v_job:=(p_payload->>'assignmentId')::uuid;
 v_maker:=o.created_by; v_kind:=o.approver;
 IF v_job IS NOT NULL THEN SELECT requested_by,approver INTO v_maker,v_kind FROM medicuria_identity.staff_assignments WHERE assignment_id=v_job; END IF;
 v_facts:=jsonb_build_object('approver',COALESCE(v_kind,'SECOND_ADMINISTRATOR'),'request',CASE WHEN v_job IS NULL THEN 'ACCOUNT' ELSE 'JOB' END,'person',o.given_name||' '||o.family_name,
  'sender',medicuria_identity.staff_person_name(p_cell,p_fac,p_by),'department',NULLIF(btrim(p_payload->>'department'),''),'reason',NULLIF(btrim(p_payload->>'reason'),''),
  'outcome',CASE WHEN p_type LIKE '%\_APPROVED' THEN 'APPROVED' WHEN p_type LIKE '%\_REFUSED' THEN 'REFUSED' WHEN p_type='STAFF_JOB_ENDED' THEN 'ENDED' END,
  'jobs',(SELECT jsonb_agg(jsonb_build_object('en',r.name_en,'fr',r.name_fr,'head',a.department_head) ORDER BY a.created_at,a.profile_code)
    FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
    WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=o.subject_id AND (v_job IS NULL OR a.assignment_id=v_job)));
 IF p_type IN('STAFF_ACCOUNT_CREATED','STAFF_JOB_PROPOSED') THEN
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   SELECT p_event,p_cell,p_fac,o.account_id,'REQUEST',x,p_by,v_facts FROM medicuria_identity.staff_approvers(p_cell,p_fac,v_kind,ARRAY[v_maker,o.subject_id]) x;
 ELSIF p_type='STAFF_JOB_ENDED' THEN
  -- Human Resources are told whatever the hospital's approval setting is: they keep the person's file.
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   SELECT p_event,p_cell,p_fac,o.account_id,'ENDED',x,p_by,v_facts||'{"approver":"HUMAN_RESOURCES"}' FROM medicuria_identity.staff_approvers(p_cell,p_fac,'HUMAN_RESOURCES',ARRAY[p_by,o.subject_id]) x;
 ELSE
  -- Decided: a request message that has not gone out yet is not needed any more.
  UPDATE medicuria_identity.staff_notices n SET status='NOT_NEEDED' FROM medicuria_identity.m33_outbox e
   WHERE e.event_id=n.event_id AND n.account_id=o.account_id AND n.kind='REQUEST' AND n.status='PENDING' AND n.message_id IS NULL
    AND (e.payload->>'assignmentId') IS NOT DISTINCT FROM v_job::text;
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   VALUES(p_event,p_cell,p_fac,o.account_id,'DECISION',v_maker,p_by,v_facts);
 END IF;
END $$;

-- For the sender in the sign-in service. Takes the messages that are due, each with its notices, and holds them for p_lease seconds.
-- Notices of one sender to one person that wait together become one message (a refusal and an ended job always have their own, because the reason must be read).
CREATE OR REPLACE FUNCTION medicuria_identity.staff_notices_lease(p_cell uuid,p_limit integer,p_lease integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_ids uuid[];
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33notices:'||p_cell::text,0));
 UPDATE medicuria_identity.staff_notices n SET message_id=g.first FROM (
   SELECT notice_id,first_value(notice_id) OVER (PARTITION BY facility_id,recipient,sender,kind,facts->>'request',CASE WHEN facts->>'outcome' IN('REFUSED','ENDED') THEN notice_id END
     ORDER BY created_at,notice_id) AS first FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND message_id IS NULL) g
  WHERE g.notice_id=n.notice_id;
 SELECT array_agg(m) INTO v_ids FROM (SELECT message_id AS m FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND next_attempt_at<=clock_timestamp()
  GROUP BY message_id ORDER BY min(created_at) LIMIT LEAST(GREATEST(p_limit,1),100)) x;
 UPDATE medicuria_identity.staff_notices SET next_attempt_at=clock_timestamp()+make_interval(secs=>p_lease) WHERE cell_id=p_cell AND message_id=ANY(v_ids);
 RETURN COALESCE((SELECT jsonb_agg(m.o) FROM (SELECT jsonb_build_object('message',message_id,'facility',min(facility_id::text),'recipient',min(recipient::text),'kind',min(kind),
   'account',min(account_id::text),'count',count(*),'facts',(jsonb_agg(facts ORDER BY created_at,notice_id))) AS o
  FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND message_id=ANY(v_ids) GROUP BY message_id) m),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_notify(uuid,uuid,uuid,text,uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.staff_request_reader(uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.staff_notices_lease(uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.staff_notices_lease(uuid,integer,integer) TO medicuria_identity_m33_screens_runtime;
COMMIT;
