-- MEDICURIA - takes access_decisions_v1.sql back. Run by a person as the identity owner, after the earlier staff sign-in and web server run again.
-- What was decided stays: an ended access stays ended, a withdrawn privilege stays withdrawn, and the columns that say who and why stay with them.
-- The earlier programs do not read those columns. After this, only authority rows decide again, and "End now" ends a grant but not the job behind it.
BEGIN;
DROP TRIGGER IF EXISTS account_change_waits ON medicuria_identity.m33_account_changes;
DROP TRIGGER IF EXISTS account_change_decided ON medicuria_identity.m33_account_changes;
-- A notice of a changed account has no text in the earlier program.
UPDATE medicuria_identity.staff_notices SET status='NOT_NEEDED' WHERE status='PENDING' AND message_id IS NULL AND facts->>'request' IN('REACTIVATE','CHANGE_JOB');
DROP POLICY IF EXISTS m33_session_administration_scope ON medicuria_identity.staff_session_registry;
CREATE POLICY m33_session_administration_scope ON medicuria_identity.staff_session_registry
 AS RESTRICTIVE FOR SELECT TO medicuria_identity_m33_screens_runtime
 USING (facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid AND EXISTS(
   SELECT FROM medicuria_identity.m33_authorities a
   WHERE a.cell_id=staff_session_registry.cell_id AND a.facility_id=staff_session_registry.facility_id
    AND a.admin_id=NULLIF(current_setting('medicuria.actor',true),'')::uuid
    AND a.active AND (a.can_revoke_session OR a.can_view_sessions) AND a.valid_until>clock_timestamp()));

-- ---- the functions as they were -------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION medicuria_identity.assert_authority(p_cell uuid, p_fac uuid, p_admin uuid, p_cap text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.admin_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_admin AND a.active
    AND a.valid_until>clock_timestamp()
    AND CASE p_cap WHEN 'REQUEST' THEN a.can_request WHEN 'APPROVE' THEN a.can_approve
         WHEN 'REVOKE' THEN a.can_revoke ELSE false END) THEN RETURN; END IF;
 IF p_cap='REQUEST' AND medicuria_identity.staff_job_authority(p_cell,p_fac,p_admin,'m33:grant_request') THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $function$;

CREATE OR REPLACE FUNCTION medicuria_identity.bg_assert_authority(p_cell uuid, p_fac uuid, p_who uuid, p_cap text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who AND a.active
    AND a.valid_until>clock_timestamp()
    AND CASE p_cap WHEN 'REQUEST' THEN a.can_request WHEN 'REVIEW' THEN a.can_review ELSE false END) THEN RETURN; END IF;
 IF p_cap='REQUEST' AND medicuria_identity.bg_may_request_by_job(p_cell,p_fac,p_who) THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $function$;

CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_notices(p_cell uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'medicuria_identity', 'pg_temp'
AS $function$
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
END $function$;

CREATE OR REPLACE FUNCTION medicuria_identity.m33s_authority(p_cell uuid, p_fac uuid, p_who uuid, p_cap text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who AND a.active AND a.valid_until>clock_timestamp()
   AND CASE p_cap WHEN 'ONBOARD' THEN a.can_onboard WHEN 'VERIFY' THEN a.can_verify
    WHEN 'PRIV_REQUEST' THEN a.can_request_privilege WHEN 'PRIV_APPROVE' THEN a.can_approve_privilege
    WHEN 'SESSION_REVOKE' THEN a.can_revoke_session ELSE false END) THEN RETURN; END IF;
 IF p_cap='ONBOARD' AND medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:account_onboard') THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $function$;

CREATE OR REPLACE FUNCTION medicuria_identity.m33s_privilege_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
 IF (NEW.privilege_id,NEW.cell_id,NEW.facility_id,NEW.subject_id,NEW.procedure_code,NEW.credential_ref,NEW.evidence_ref,
  NEW.valid_from,NEW.valid_until,NEW.requested_by)
  IS DISTINCT FROM (OLD.privilege_id,OLD.cell_id,OLD.facility_id,OLD.subject_id,OLD.procedure_code,OLD.credential_ref,
  OLD.evidence_ref,OLD.valid_from,OLD.valid_until,OLD.requested_by) THEN
  RAISE EXCEPTION 'PRIVILEGE_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.status<>'PENDING' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION medicuria_identity.revoke_workforce_grant(p_cell uuid, p_fac uuid, p_actor uuid, p_admin uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'medicuria_identity'
AS $function$
DECLARE g medicuria_identity.workforce_grants;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'REVOKE');
 SELECT * INTO g FROM medicuria_identity.workforce_grants
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GRANT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF NOT g.active THEN RETURN g.grant_revision; END IF;
 UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=grant_revision+1,
  revoked_at=clock_timestamp(),revoked_by=p_admin,reviewed_at=clock_timestamp()
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor RETURNING grant_revision INTO g.grant_revision;
 PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REVOKED',NULL,p_fac,p_actor,p_admin);
 RETURN g.grant_revision;
END $function$;

CREATE OR REPLACE FUNCTION medicuria_identity.revoke_workforce_grant_with_reason(p_cell uuid, p_fac uuid, p_actor uuid, p_admin uuid, p_reason text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'medicuria_identity'
AS $function$
DECLARE v_rev bigint; v_before bigint;
BEGIN
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
  RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT grant_revision INTO v_before FROM medicuria_identity.workforce_grants
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor;
 v_rev:=medicuria_identity.revoke_workforce_grant(p_cell,p_fac,p_actor,p_admin);
 IF v_before IS NOT NULL AND v_rev>v_before THEN
  INSERT INTO medicuria_identity.grant_revocation_reasons(cell_id,facility_id,actor_id,grant_revision,reason,admin_id)
   VALUES(p_cell,p_fac,p_actor,v_rev,btrim(p_reason),p_admin);
 END IF;
 RETURN v_rev;
END $function$;

CREATE OR REPLACE FUNCTION medicuria_identity.staff_audience_rights(p_cell uuid, p_fac uuid, p_actor uuid)
 RETURNS TABLE(audience text, permissions text[])
 LANGUAGE sql
 STABLE
AS $function$
 WITH mine AS MATERIALIZED (SELECT medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor) AS perms),
 -- The rights a job holds in its profile although they belong to another service than operations and clinical, and that service.
 by_profile(pattern,service) AS (VALUES('m34:activity\_%','-audit$'),('programmes:followup:%','-programmes$'),('m17:restricted\_specialty','-specialty$')),
 held AS (
  SELECT x.audience::text AS audience,x.permissions FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.job_audience_access x ON x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.profile_code=a.profile_code AND (a.department_head OR NOT x.department_head)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()),
 -- A job to which an administrator added such a right reaches that service, whether or not the job used it before.
 added AS (
  SELECT (SELECT min(x.audience::text) FROM medicuria_identity.job_audience_access x WHERE x.cell_id=p_cell AND x.facility_id=p_fac AND x.audience ~ b.service) AS audience,
   ARRAY(SELECT p FROM mine CROSS JOIN LATERAL unnest(mine.perms) p WHERE p LIKE b.pattern) AS permissions
   FROM by_profile b WHERE EXISTS(SELECT 1 FROM held)),
 every AS (SELECT * FROM held UNION ALL SELECT * FROM added WHERE added.audience IS NOT NULL AND cardinality(added.permissions)>0)
 SELECT h.audience,COALESCE(array_agg(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL
   AND EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=p AND c.active)
   AND ((h.audience !~ '-(operations|clinical)$' AND NOT EXISTS(SELECT 1 FROM by_profile b WHERE p LIKE b.pattern)) OR p=ANY(mine.perms))),'{}')
  FROM every h CROSS JOIN mine LEFT JOIN LATERAL unnest(h.permissions) p ON true GROUP BY h.audience
$function$;

-- A right that a running request added goes with the person's next sign-in; the request itself stays written as approved.
CREATE OR REPLACE FUNCTION medicuria_identity.rebuild_assignment_grant(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE v_perms text[]; v_from timestamptz; v_until timestamptz; v_rev bigint;
BEGIN
 IF p_admin=p_actor THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 v_perms:=medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor);
 IF COALESCE(array_length(v_perms,1),0)=0 THEN
  UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=grant_revision+1,revoked_at=clock_timestamp(),
    revoked_by=p_admin,reviewed_at=clock_timestamp()
   WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND active AND source_ref LIKE 'job-assignment:%'
   RETURNING grant_revision INTO v_rev;
  RETURN COALESCE(v_rev,0);
 END IF;
 IF array_length(v_perms,1)>512 THEN RAISE EXCEPTION 'TOO_MANY_PERMISSIONS' USING ERRCODE='23514'; END IF;
 SELECT min(starts_at),min(ends_at) INTO v_from,v_until FROM medicuria_identity.staff_assignments
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp();
 INSERT INTO medicuria_identity.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,
   shift_from,shift_until,valid_until,approved_by,source_ref)
  VALUES(p_cell,p_fac,p_actor,1,v_perms,true,v_from,v_until,v_until,p_admin,'job-assignment:'||p_actor::text)
 ON CONFLICT(cell_id,facility_id,actor_id) DO UPDATE SET grant_revision=workforce_grants.grant_revision+1,
   permissions=EXCLUDED.permissions,active=true,shift_from=EXCLUDED.shift_from,shift_until=EXCLUDED.shift_until,
   valid_until=EXCLUDED.valid_until,approved_by=EXCLUDED.approved_by,source_ref=EXCLUDED.source_ref,
   reviewed_at=clock_timestamp(),revoked_at=NULL,revoked_by=NULL
 RETURNING grant_revision INTO v_rev;
 RETURN v_rev;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.staff_access_current(p_cell uuid,p_actor uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_fac uuid; v_perms text[]; g medicuria_identity.workforce_grants; v_until timestamptz; v_by uuid; v_id uuid;
BEGIN
 IF p_cell IS NULL OR p_actor IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RETURN NULL; END IF;
 SELECT o.facility_id INTO v_fac FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id)
  WHERE o.cell_id=p_cell AND o.subject_id=p_actor AND w.status='ACTIVE' AND w.expires_at>clock_timestamp();
 IF v_fac IS NULL THEN RETURN NULL; END IF;
 PERFORM set_config('medicuria.facility',v_fac::text,true);
 v_perms:=medicuria_identity.assignment_permissions(p_cell,v_fac,p_actor);
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor;
 SELECT min(ends_at) INTO v_until FROM medicuria_identity.staff_assignments
  WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp();
 IF g.actor_id IS NOT NULL AND g.active AND g.permissions=v_perms AND g.valid_until=v_until AND g.source_ref LIKE 'job-assignment:%' THEN RETURN v_fac; END IF;
 IF cardinality(v_perms)=0 AND (g.actor_id IS NULL OR NOT g.active) THEN RETURN NULL; END IF;
 -- Something changed: one caller at a time rebuilds it, and looks again first.
 PERFORM pg_advisory_xact_lock(hashtextextended('m33grant:'||p_cell::text||':'||p_actor::text,0));
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor;
 IF g.actor_id IS NOT NULL AND g.active AND g.permissions=v_perms AND g.valid_until IS NOT DISTINCT FROM v_until AND g.source_ref LIKE 'job-assignment:%' THEN RETURN v_fac; END IF;
 -- A grant that somebody gave by hand (M33-S03) is never replaced from here.
 IF g.actor_id IS NOT NULL AND g.active AND g.source_ref NOT LIKE 'job-assignment:%' THEN RETURN NULL; END IF;
 SELECT assignment_id,decided_by INTO v_id,v_by FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor
  AND status IN('ACTIVE','ENDED') ORDER BY (status='ACTIVE' AND ends_at>clock_timestamp()) DESC,decided_at DESC LIMIT 1;
 IF v_by IS NULL THEN RETURN NULL; END IF;
 PERFORM medicuria_identity.rebuild_assignment_grant(p_cell,v_fac,p_actor,v_by);
 PERFORM medicuria_identity.append_admin_audit(p_cell,CASE WHEN cardinality(v_perms)=0 THEN 'GRANT_REVOKED' ELSE 'GRANT_APPROVED' END,v_id,v_fac,p_actor,v_by);
 RETURN CASE WHEN cardinality(v_perms)=0 THEN NULL ELSE v_fac END;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.decide_grant_request(p_request uuid,p_checker uuid,p_approve boolean)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE r medicuria_identity.grant_requests; v_rev bigint; v_new text:=CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END;
BEGIN
 SELECT * INTO r FROM medicuria_identity.grant_requests WHERE request_id=p_request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM medicuria_identity.assert_scope(r.cell_id,r.facility_id);
 PERFORM medicuria_identity.assert_authority(r.cell_id,r.facility_id,p_checker,'APPROVE');
 IF p_checker=r.requested_by OR p_checker=r.actor_id THEN
  RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF r.status<>'PENDING' THEN
  IF r.status=v_new AND r.decided_by=p_checker THEN
   SELECT grant_revision INTO v_rev FROM medicuria_identity.workforce_grants
    WHERE cell_id=r.cell_id AND facility_id=r.facility_id AND actor_id=r.actor_id;
   RETURN COALESCE(v_rev,0);
  END IF;
  RAISE EXCEPTION 'INVALID_TRANSITION:%->%',r.status,v_new USING ERRCODE='55000';
 END IF;
 IF p_approve AND r.valid_until<=clock_timestamp() THEN
  RAISE EXCEPTION 'REQUEST_EXPIRED' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.grant_requests SET status=v_new,decided_by=p_checker,decided_at=clock_timestamp()
  WHERE request_id=p_request;
 v_rev:=0;
 IF p_approve THEN
  INSERT INTO medicuria_identity.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,
    shift_from,shift_until,valid_until,approved_by,source_ref)
   VALUES(r.cell_id,r.facility_id,r.actor_id,1,r.permissions,true,r.shift_from,r.shift_until,r.valid_until,
    p_checker,'maker-checker:'||r.request_id::text)
  ON CONFLICT(cell_id,facility_id,actor_id) DO UPDATE SET grant_revision=workforce_grants.grant_revision+1,
    permissions=EXCLUDED.permissions,active=true,shift_from=EXCLUDED.shift_from,shift_until=EXCLUDED.shift_until,
    valid_until=EXCLUDED.valid_until,approved_by=EXCLUDED.approved_by,source_ref=EXCLUDED.source_ref,
    reviewed_at=clock_timestamp(),revoked_at=NULL,revoked_by=NULL
  RETURNING grant_revision INTO v_rev;
 END IF;
 PERFORM medicuria_identity.append_admin_audit(r.cell_id,CASE WHEN p_approve THEN 'GRANT_APPROVED' ELSE 'GRANT_REJECTED' END,
  p_request,r.facility_id,r.actor_id,p_checker);
 RETURN v_rev;
END $$;
ALTER FUNCTION medicuria_identity.rebuild_assignment_grant(uuid,uuid,uuid,uuid) SECURITY DEFINER;
ALTER FUNCTION medicuria_identity.decide_grant_request(uuid,uuid,boolean) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;

REVOKE EXECUTE ON FUNCTION medicuria_identity.revoke_workforce_grant_with_reason(uuid,uuid,uuid,uuid,text) FROM medicuria_identity_m33_screens_runtime;

-- ---- the functions that were new ------------------------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS medicuria_identity.account_change_notice(),medicuria_identity.read_break_glass_people(uuid,uuid,uuid,integer),medicuria_identity.emergency_reviewers(uuid,uuid),
 medicuria_identity.withdraw_clinical_privilege(uuid,uuid,uuid,uuid,uuid,text),
 medicuria_identity.submit_grant_request_with_reason(uuid,uuid,uuid,uuid,text[],timestamptz,timestamptz,timestamptz,uuid,text),
 medicuria_identity.end_requested_access(uuid,uuid,uuid,uuid,text),medicuria_identity.end_access_held(uuid,uuid,uuid,uuid,text),
 medicuria_identity.end_sign_in(uuid,uuid,uuid,uuid,uuid,text),medicuria_identity.session_list_reader(uuid,uuid,uuid),medicuria_identity.access_people(uuid,uuid,uuid),
 medicuria_identity.access_decision_block(uuid,uuid,uuid,uuid,uuid),medicuria_identity.access_authorities(uuid,uuid,uuid),medicuria_identity.bg_director_reviews(uuid,uuid,uuid),
 medicuria_identity.access_may_end(uuid,uuid,uuid),medicuria_identity.access_may_approve(uuid,uuid,uuid),medicuria_identity.access_approver(uuid),
 medicuria_identity.set_access_deciders(uuid,text,boolean),medicuria_identity.renew_ended_access(uuid),medicuria_identity.person_access_until(uuid,uuid,uuid),
 medicuria_identity.person_permissions(uuid,uuid,uuid),medicuria_identity.running_requests(uuid,uuid,uuid),medicuria_identity.reserved_rights();
COMMIT;
