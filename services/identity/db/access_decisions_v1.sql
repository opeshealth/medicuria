-- MEDICURIA M33 additive: who decides about access, and an access or privilege that is ended really ends (24 December 2026).
-- Apply last, after administration_settings_v1.sql, as the same owner. Safe to apply again. Gives nobody a job and ends nothing by itself.
--
-- 1. The approver the hospital chose for staff accounts (m33.staff.accountApprover) also decides a reactivation, a job change, a role, a request for
--    access and a clinical privilege. Staff sign-in copies the choice here (set_access_deciders). Nobody decides what they asked for or what is theirs:
--    those refusals stay in each function and are no setting.
-- 2. An administrator whose authority comes from an approved job may do and see what an administrator with an authority row may.
-- 3. "End now" and "Remove the access" also end the jobs that give the access. Before, the next sign-in gave it back (staff_access_current).
-- 4. A clinical privilege can be withdrawn, and a request for access keeps its reason.
-- 5. The hospital director may review emergency accesses when the hospital says so (off, as before). Never their own: review_break_glass refuses it.
-- 6. An approved request for access ADDS to the rights of the person's job, for its period. Before, it replaced them and the person could not sign in.
-- Undo: undo/U_access_decisions_v1.sql.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.administration_settings') IS NULL THEN RAISE EXCEPTION 'apply administration_settings_v1.sql first'; END IF;
END $g$;

-- ---- the two choices, copied from staff sign-in ---------------------------------------------------------------------------------
ALTER TABLE medicuria_identity.administration_settings
 ADD COLUMN IF NOT EXISTS account_approver varchar(24) NOT NULL DEFAULT 'HUMAN_RESOURCES' CHECK(account_approver IN('HUMAN_RESOURCES','SECOND_ADMINISTRATOR')),
 ADD COLUMN IF NOT EXISTS director_reviews_emergency boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION medicuria_identity.set_access_deciders(p_cell uuid,p_approver text,p_director boolean) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE v_changed boolean;
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 INSERT INTO medicuria_identity.administration_settings AS s(cell_id,account_approver,director_reviews_emergency) VALUES(p_cell,p_approver,p_director)
  ON CONFLICT(cell_id) DO UPDATE SET account_approver=EXCLUDED.account_approver,director_reviews_emergency=EXCLUDED.director_reviews_emergency
  WHERE (s.account_approver,s.director_reviews_emergency) IS DISTINCT FROM (EXCLUDED.account_approver,EXCLUDED.director_reviews_emergency)
  RETURNING true INTO v_changed;
 RETURN COALESCE(v_changed,false);
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.access_approver(p_cell uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT COALESCE((SELECT account_approver FROM medicuria_identity.administration_settings WHERE cell_id=p_cell),'HUMAN_RESOURCES')
$$;

-- ---- who may do what ------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION medicuria_identity.access_may_approve(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT medicuria_identity.staff_may_approve(p_cell,p_fac,p_who,medicuria_identity.access_approver(p_cell))
$$;
-- Ending an access takes rights away, so whoever prepares accounts may do it, as end_staff_job already allows. m33:access_review does the same
-- for the hospital director (drawing 15) and for a job the hospital names itself.
CREATE OR REPLACE FUNCTION medicuria_identity.access_may_end(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who
   AND a.active AND a.can_onboard AND a.valid_until>clock_timestamp())
  OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:account_onboard')
  OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:access_review')
  OR medicuria_identity.access_may_approve(p_cell,p_fac,p_who)
$$;
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_authority(p_cell uuid,p_fac uuid,p_who uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who AND a.active AND a.valid_until>clock_timestamp()
   AND CASE p_cap WHEN 'ONBOARD' THEN a.can_onboard WHEN 'VERIFY' THEN a.can_verify
    WHEN 'PRIV_REQUEST' THEN a.can_request_privilege WHEN 'PRIV_APPROVE' THEN a.can_approve_privilege
    WHEN 'SESSION_REVOKE' THEN a.can_revoke_session ELSE false END) THEN RETURN; END IF;
 IF (CASE p_cap WHEN 'ONBOARD' THEN medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:account_onboard')
   WHEN 'PRIV_REQUEST' THEN medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:privilege_request')
   WHEN 'SESSION_REVOKE' THEN medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:session_revoke')
   WHEN 'VERIFY' THEN medicuria_identity.access_may_approve(p_cell,p_fac,p_who)
   WHEN 'PRIV_APPROVE' THEN medicuria_identity.access_may_approve(p_cell,p_fac,p_who) ELSE false END) THEN RETURN; END IF;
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
 IF (CASE p_cap WHEN 'REQUEST' THEN medicuria_identity.staff_job_authority(p_cell,p_fac,p_admin,'m33:grant_request')
   WHEN 'APPROVE' THEN medicuria_identity.access_may_approve(p_cell,p_fac,p_admin)
   WHEN 'REVOKE' THEN medicuria_identity.access_may_end(p_cell,p_fac,p_admin) ELSE false END) THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $$;

-- The director whom the hospital lets review. An acting director is not one of them: this database cannot see for which days they act.
ALTER TABLE medicuria_identity.bg_authorities ADD COLUMN IF NOT EXISTS reviews_by_setting boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION medicuria_identity.bg_director_reviews(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT COALESCE((SELECT director_reviews_emergency FROM medicuria_identity.administration_settings WHERE cell_id=p_cell),false)
  AND (EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who
    AND a.reviews_by_setting AND a.active AND a.valid_until>clock_timestamp())
   OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'identity:emergency_access_overview'))
$$;
CREATE OR REPLACE FUNCTION medicuria_identity.bg_assert_authority(p_cell uuid,p_fac uuid,p_who uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who AND a.active
    AND a.valid_until>clock_timestamp()
    AND CASE p_cap WHEN 'REQUEST' THEN a.can_request WHEN 'REVIEW' THEN a.can_review ELSE false END) THEN RETURN; END IF;
 IF p_cap='REQUEST' AND medicuria_identity.bg_may_request_by_job(p_cell,p_fac,p_who) THEN RETURN; END IF;
 IF p_cap='REVIEW' AND medicuria_identity.bg_director_reviews(p_cell,p_fac,p_who) THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
END $$;

-- ---- what a person holds, for the pages -----------------------------------------------------------------------------------------
-- One answer for the three groups of authorities, whether they come from a row or from a job: the same checks the steps use.
CREATE OR REPLACE FUNCTION medicuria_identity.access_authorities(p_cell uuid,p_fac uuid,p_who uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE cap text; s text[]:='{}'; g text[]:='{}'; e text[]:='{}'; v_admin boolean;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 FOREACH cap IN ARRAY ARRAY['ONBOARD','VERIFY','PRIV_REQUEST','PRIV_APPROVE','SESSION_REVOKE'] LOOP
  BEGIN PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_who,cap); s:=s||cap; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 IF EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who
   AND a.active AND a.can_view_sessions AND a.valid_until>clock_timestamp()) THEN s:=s||'SESSION_VIEW'::text; END IF;
 FOREACH cap IN ARRAY ARRAY['REQUEST','APPROVE','REVOKE'] LOOP
  BEGIN PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_who,cap); g:=g||cap; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 IF EXISTS(SELECT 1 FROM medicuria_identity.admin_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who
   AND a.active AND a.can_view_grants AND a.valid_until>clock_timestamp()) THEN g:=g||'VIEW'::text; END IF;
 FOREACH cap IN ARRAY ARRAY['REQUEST','REVIEW'] LOOP
  BEGIN PERFORM medicuria_identity.bg_assert_authority(p_cell,p_fac,p_who,cap); e:=e||cap; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 -- The administrator sees the emergency accesses on their drawn page: no request, no review.
 v_admin:=medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:account_onboard');
 IF v_admin OR EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who
   AND a.active AND a.can_view_queue AND a.valid_until>clock_timestamp()) THEN e:=e||'VIEW'::text; END IF;
 RETURN jsonb_build_object('screens',s,'grants',g,'emergencyAccess',e,'approver',medicuria_identity.access_approver(p_cell),'requestsAddToJob',true);
END $$;
-- Why this person may not decide something, or NULL when they may: the pages show the step only to whoever can take it, and name who decides.
CREATE OR REPLACE FUNCTION medicuria_identity.access_decision_block(p_cell uuid,p_fac uuid,p_who uuid,p_maker uuid,p_subject uuid) RETURNS text
LANGUAGE plpgsql STABLE AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF p_who=p_maker THEN RETURN 'YOU_PREPARED_IT'; END IF;
 IF p_who=p_subject THEN RETURN 'IT_IS_YOURS'; END IF;
 BEGIN PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_who,'VERIFY'); RETURN NULL;
 EXCEPTION WHEN insufficient_privilege THEN RETURN medicuria_identity.access_approver(p_cell)||'_DECIDES'; END;
END $$;
-- The names of the staff, for whoever works with one of these lists. Not everybody is in the practitioner register.
CREATE OR REPLACE FUNCTION medicuria_identity.access_people(p_cell uuid,p_fac uuid,p_who uuid) RETURNS TABLE(person_id uuid,name text)
LANGUAGE plpgsql STABLE AS $$
DECLARE v jsonb:=medicuria_identity.access_authorities(p_cell,p_fac,p_who);
BEGIN
 -- A person who may only ask for an emergency access works with none of these lists.
 IF jsonb_array_length(v->'screens')+jsonb_array_length(v->'grants')=0 AND NOT (v->'emergencyAccess' ? 'REVIEW' OR v->'emergencyAccess' ? 'VIEW') THEN
  RAISE EXCEPTION 'AUTHORITY_DENIED:PEOPLE' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT o.subject_id,(o.given_name||' '||o.family_name)::text FROM medicuria_identity.staff_account_people o WHERE o.cell_id=p_cell AND o.facility_id=p_fac
  UNION ALL SELECT q.person_id,q.display_name::text FROM medicuria_identity.staff_request_people q WHERE q.cell_id=p_cell AND q.facility_id=p_fac
   AND NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people o WHERE o.cell_id=p_cell AND o.subject_id=q.person_id);
END $$;
-- The list of sessions opens to the same people as before and to an administrator by job (access_review_viewer_v1.sql made the policy).
CREATE OR REPLACE FUNCTION medicuria_identity.session_list_reader(p_cell uuid,p_fac uuid,p_who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who
   AND a.active AND (a.can_revoke_session OR a.can_view_sessions) AND a.valid_until>clock_timestamp())
  OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:session_revoke')
$$;

-- Ending somebody's sign-in: checked, audited and answered once here. The sign-in database then ends the sessions, before this transaction commits.
CREATE OR REPLACE FUNCTION medicuria_identity.end_sign_in(p_cmd uuid,p_cell uuid,p_fac uuid,p_person uuid,p_by uuid,p_reason text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE prev text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'SESSION_REVOKE');
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'SIGN_IN_END');
 IF prev IS NOT NULL THEN PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_person); RETURN 'REPLAYED'; END IF;
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 IF p_person=p_by THEN RAISE EXCEPTION 'SELF_CHANGE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people o WHERE o.cell_id=p_cell AND o.facility_id=p_fac AND o.subject_id=p_person)
  AND NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_request_people q WHERE q.cell_id=p_cell AND q.facility_id=p_fac AND q.person_id=p_person) THEN
  RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'SIGN_IN_END',p_person,'ENDED','SESSION_REVOKED',p_person,p_by,
  jsonb_build_object('subjectId',p_person,'reason',btrim(p_reason)));
END $$;

-- ---- ending an access -----------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_identity.grant_requests
 ADD COLUMN IF NOT EXISTS reason varchar(500) CHECK(reason IS NULL OR char_length(btrim(reason)) BETWEEN 5 AND 500),
 ADD COLUMN IF NOT EXISTS ended_by uuid, ADD COLUMN IF NOT EXISTS ended_at timestamptz,
 -- Set when the request is approved for a person with a staff account. Older approvals do not count again: what was ended then stays ended.
 ADD COLUMN IF NOT EXISTS adds_to_job boolean NOT NULL DEFAULT false;
-- ---- what a person may do now: the jobs, and the requests that run beside them ---------------------------------------------------
-- The approved requests that add something at this moment.
CREATE OR REPLACE FUNCTION medicuria_identity.running_requests(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS SETOF medicuria_identity.grant_requests
LANGUAGE sql STABLE AS $$
 SELECT * FROM medicuria_identity.grant_requests WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND adds_to_job AND status='APPROVED'
  AND ended_at IS NULL AND shift_from<=clock_timestamp() AND LEAST(shift_until,valid_until)>clock_timestamp()
$$;
-- Without a running job there is nothing to add to. The authority to manage accounts is still read from the job alone (staff_job_authority), so a
-- request can never make somebody an administrator.
CREATE OR REPLACE FUNCTION medicuria_identity.person_permissions(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS text[] LANGUAGE sql STABLE AS $$
 WITH job AS MATERIALIZED (SELECT medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor) AS perms)
 SELECT CASE WHEN cardinality(job.perms)=0 THEN job.perms ELSE ARRAY(
   SELECT unnest(job.perms) UNION SELECT x.p FROM medicuria_identity.running_requests(p_cell,p_fac,p_actor) r CROSS JOIN LATERAL unnest(r.permissions) x(p)
    WHERE EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=x.p AND c.active) ORDER BY 1) END FROM job
$$;
-- The first moment something ends: a job or a request. The grant is then built again from what is left.
CREATE OR REPLACE FUNCTION medicuria_identity.person_access_until(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$
 SELECT LEAST((SELECT min(ends_at) FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor
   AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp()),
  (SELECT min(LEAST(r.shift_until,r.valid_until)) FROM medicuria_identity.running_requests(p_cell,p_fac,p_actor) r))
$$;
-- As in rights_ceiling_v1.sql, with the requests. When the last job ends, the requests beside it end too: a later job starts without them.
CREATE OR REPLACE FUNCTION medicuria_identity.rebuild_assignment_grant(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_perms text[]; v_from timestamptz; v_until timestamptz; v_rev bigint;
BEGIN
 IF p_admin=p_actor THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 v_perms:=medicuria_identity.person_permissions(p_cell,p_fac,p_actor);
 IF COALESCE(array_length(v_perms,1),0)=0 THEN
  UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=grant_revision+1,revoked_at=clock_timestamp(),
    revoked_by=p_admin,reviewed_at=clock_timestamp()
   WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND active AND source_ref LIKE 'job-assignment:%'
   RETURNING grant_revision INTO v_rev;
  UPDATE medicuria_identity.grant_requests SET ended_by=p_admin,ended_at=clock_timestamp()
   WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND adds_to_job AND status='APPROVED' AND ended_at IS NULL;
  RETURN COALESCE(v_rev,0);
 END IF;
 IF array_length(v_perms,1)>512 THEN RAISE EXCEPTION 'TOO_MANY_PERMISSIONS' USING ERRCODE='23514'; END IF;
 SELECT min(starts_at) INTO v_from FROM medicuria_identity.staff_assignments
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp();
 v_until:=medicuria_identity.person_access_until(p_cell,p_fac,p_actor);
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
-- As in staff_onboarding_v1.sql, with the requests. A person whose job rights were replaced by a request approved earlier gets both here.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_access_current(p_cell uuid,p_actor uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_fac uuid; v_perms text[]; g medicuria_identity.workforce_grants; v_until timestamptz; v_by uuid; v_id uuid;
BEGIN
 IF p_cell IS NULL OR p_actor IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RETURN NULL; END IF;
 SELECT o.facility_id INTO v_fac FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id)
  WHERE o.cell_id=p_cell AND o.subject_id=p_actor AND w.status='ACTIVE' AND w.expires_at>clock_timestamp();
 IF v_fac IS NULL THEN RETURN NULL; END IF;
 PERFORM set_config('medicuria.facility',v_fac::text,true);
 v_perms:=medicuria_identity.person_permissions(p_cell,v_fac,p_actor);
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor;
 v_until:=medicuria_identity.person_access_until(p_cell,v_fac,p_actor);
 IF g.actor_id IS NOT NULL AND g.active AND g.permissions=v_perms AND g.valid_until=v_until AND g.source_ref LIKE 'job-assignment:%' THEN RETURN v_fac; END IF;
 IF cardinality(v_perms)=0 AND (g.actor_id IS NULL OR NOT g.active OR g.source_ref NOT LIKE 'job-assignment:%') THEN RETURN NULL; END IF;
 -- Something changed: one caller at a time rebuilds it, and looks again first.
 PERFORM pg_advisory_xact_lock(hashtextextended('m33grant:'||p_cell::text||':'||p_actor::text,0));
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor;
 IF g.actor_id IS NOT NULL AND g.active AND g.source_ref LIKE 'maker-checker:%' THEN
  UPDATE medicuria_identity.grant_requests SET adds_to_job=true WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor AND status='APPROVED'
   AND ended_at IS NULL AND NOT adds_to_job AND g.source_ref='maker-checker:'||request_id::text;
 -- A grant that came from anywhere else is never replaced from here.
 ELSIF g.actor_id IS NOT NULL AND g.active AND g.source_ref NOT LIKE 'job-assignment:%' THEN RETURN NULL; END IF;
 v_perms:=medicuria_identity.person_permissions(p_cell,v_fac,p_actor);
 v_until:=medicuria_identity.person_access_until(p_cell,v_fac,p_actor);
 IF g.actor_id IS NOT NULL AND g.active AND g.permissions=v_perms AND g.valid_until IS NOT DISTINCT FROM v_until AND g.source_ref LIKE 'job-assignment:%' THEN RETURN v_fac; END IF;
 SELECT assignment_id,decided_by INTO v_id,v_by FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor
  AND status IN('ACTIVE','ENDED') ORDER BY (status='ACTIVE' AND ends_at>clock_timestamp()) DESC,decided_at DESC LIMIT 1;
 IF v_by IS NULL THEN RETURN NULL; END IF;
 PERFORM medicuria_identity.rebuild_assignment_grant(p_cell,v_fac,p_actor,v_by);
 PERFORM medicuria_identity.append_admin_audit(p_cell,CASE WHEN cardinality(v_perms)=0 THEN 'GRANT_REVOKED' ELSE 'GRANT_APPROVED' END,v_id,v_fac,p_actor,v_by);
 RETURN CASE WHEN cardinality(v_perms)=0 THEN NULL ELSE v_fac END;
END $$;
-- As in workforce_grant_admin_v1.sql. Only for a person with a staff account the approval adds to the job; anybody else gets the grant as before.
CREATE OR REPLACE FUNCTION medicuria_identity.decide_grant_request(p_request uuid,p_checker uuid,p_approve boolean) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE r medicuria_identity.grant_requests; v_rev bigint; v_new text:=CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END; v_staff boolean;
BEGIN
 -- The person first, then the request: the same order as a sign-in, so the two never wait for each other.
 SELECT * INTO r FROM medicuria_identity.grant_requests WHERE request_id=p_request;
 IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33grant:'||r.cell_id::text||':'||r.actor_id::text,0));
 SELECT * INTO r FROM medicuria_identity.grant_requests WHERE request_id=p_request FOR UPDATE;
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
 v_staff:=EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people WHERE cell_id=r.cell_id AND facility_id=r.facility_id AND subject_id=r.actor_id);
 IF p_approve AND (CASE WHEN v_staff THEN LEAST(r.shift_until,r.valid_until) ELSE r.valid_until END)<=clock_timestamp() THEN
  RAISE EXCEPTION 'REQUEST_EXPIRED' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.grant_requests SET status=v_new,decided_by=p_checker,decided_at=clock_timestamp(),adds_to_job=p_approve AND v_staff
  WHERE request_id=p_request;
 v_rev:=0;
 IF p_approve AND v_staff THEN
  -- A person whose job has not started yet gets it with the job.
  IF cardinality(medicuria_identity.assignment_permissions(r.cell_id,r.facility_id,r.actor_id))>0 THEN
   v_rev:=medicuria_identity.rebuild_assignment_grant(r.cell_id,r.facility_id,r.actor_id,p_checker); END IF;
 ELSIF p_approve THEN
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
-- One of two jobs, or a request, has reached its end: the grant is built again from what is left, or closed, without waiting for a sign-in.
-- The staff sign-in calls it regularly. Returns how many people it looked at.
CREATE OR REPLACE FUNCTION medicuria_identity.renew_ended_access(p_cell uuid) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE a record; n integer:=0; v_fac text:=current_setting('medicuria.facility',true);
BEGIN
 FOR a IN SELECT g.actor_id FROM medicuria_identity.workforce_grants g JOIN medicuria_identity.staff_account_people o ON o.cell_id=g.cell_id AND o.facility_id=g.facility_id
   AND o.subject_id=g.actor_id JOIN medicuria_identity.workforce_accounts w ON w.account_id=o.account_id AND w.status='ACTIVE' AND w.expires_at>clock_timestamp()
  WHERE g.cell_id=p_cell AND g.active AND g.valid_until<=clock_timestamp() AND g.source_ref LIKE 'job-assignment:%' ORDER BY g.valid_until LIMIT 200 LOOP
  PERFORM medicuria_identity.staff_access_current(p_cell,a.actor_id); n:=n+1;
 END LOOP;
 PERFORM set_config('medicuria.facility',COALESCE(v_fac,''),true);
 RETURN n;
END $$;
-- ---- ending it -------------------------------------------------------------------------------------------------------------------
-- Ends everything that gives this person rights: the grant and the jobs behind it. One transaction, one audit row per job and one for the grant.
CREATE OR REPLACE FUNCTION medicuria_identity.end_access_held(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid,p_reason text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE g medicuria_identity.workforce_grants; a record; v_event uuid; v_jobs integer:=0; v_found boolean; v_payload jsonb;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'REVOKE');
 IF p_actor=p_admin THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 -- The same lock as staff_access_current: a sign-in at this moment cannot build the grant again from a job that is just being ended.
 PERFORM pg_advisory_xact_lock(hashtextextended('m33grant:'||p_cell::text||':'||p_actor::text,0));
 FOR a IN SELECT assignment_id FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor
   AND status='ACTIVE' AND ends_at>clock_timestamp() ORDER BY created_at,assignment_id FOR UPDATE LOOP
  UPDATE medicuria_identity.staff_assignments SET status='ENDED',ended_by=p_admin,ended_at=clock_timestamp() WHERE assignment_id=a.assignment_id;
  PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REVOKED',a.assignment_id,p_fac,p_actor,p_admin);
  v_event:=gen_random_uuid();
  v_payload:=jsonb_build_object('subjectId',p_actor,'assignmentId',a.assignment_id,'reason',NULLIF(btrim(p_reason),''),'actor',p_admin);
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(v_event,p_cell,p_fac,'STAFF_JOB_ENDED',a.assignment_id,v_payload);
  IF EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND subject_id=p_actor) THEN
   PERFORM medicuria_identity.staff_notify(p_cell,p_fac,v_event,'STAFF_JOB_ENDED',p_admin,v_payload); END IF;
  v_jobs:=v_jobs+1;
 END LOOP;
 -- The approved requests go with it, or the next job would bring them back.
 UPDATE medicuria_identity.grant_requests q SET ended_by=p_admin,ended_at=clock_timestamp()
  WHERE q.cell_id=p_cell AND q.facility_id=p_fac AND q.actor_id=p_actor AND q.status='APPROVED' AND q.ended_at IS NULL AND (q.adds_to_job
   OR EXISTS(SELECT 1 FROM medicuria_identity.workforce_grants w WHERE w.cell_id=p_cell AND w.facility_id=p_fac AND w.actor_id=p_actor AND w.active
    AND w.source_ref='maker-checker:'||q.request_id::text));
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor FOR UPDATE;
 v_found:=FOUND;
 -- Jobs that never led to a sign-in have no grant yet: ending them is the whole answer.
 IF NOT v_found THEN
  IF v_jobs=0 THEN RAISE EXCEPTION 'GRANT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  RETURN 0;
 END IF;
 IF NOT g.active THEN RETURN g.grant_revision; END IF;
 UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=grant_revision+1,
  revoked_at=clock_timestamp(),revoked_by=p_admin,reviewed_at=clock_timestamp()
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor RETURNING grant_revision INTO g.grant_revision;
 PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REVOKED',NULL,p_fac,p_actor,p_admin);
 RETURN g.grant_revision;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.revoke_workforce_grant(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid) RETURNS bigint
LANGUAGE sql AS $$ SELECT medicuria_identity.end_access_held(p_cell,p_fac,p_actor,p_admin,NULL) $$;
CREATE OR REPLACE FUNCTION medicuria_identity.revoke_workforce_grant_with_reason(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid,p_reason text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE v_rev bigint; v_before bigint;
BEGIN
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
  RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT grant_revision INTO v_before FROM medicuria_identity.workforce_grants
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor;
 v_rev:=medicuria_identity.end_access_held(p_cell,p_fac,p_actor,p_admin,p_reason);
 IF v_before IS NOT NULL AND v_rev>v_before THEN
  INSERT INTO medicuria_identity.grant_revocation_reasons(cell_id,facility_id,actor_id,grant_revision,reason,admin_id)
   VALUES(p_cell,p_fac,p_actor,v_rev,btrim(p_reason),p_admin);
 END IF;
 RETURN v_rev;
END $$;
-- Ends the extra access one approved request gave. The person keeps the access of their job, which is given back in the same transaction.
CREATE OR REPLACE FUNCTION medicuria_identity.end_requested_access(p_request uuid,p_cell uuid,p_fac uuid,p_by uuid,p_reason text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE r medicuria_identity.grant_requests; v_rev bigint;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_by,'REVOKE');
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM medicuria_identity.grant_requests WHERE request_id=p_request AND cell_id=p_cell AND facility_id=p_fac;
 IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33grant:'||p_cell::text||':'||r.actor_id::text,0));
 SELECT * INTO r FROM medicuria_identity.grant_requests WHERE request_id=p_request FOR UPDATE;
 IF r.actor_id=p_by THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 -- The answer names the person, so the sign-in can end their sessions.
 IF r.ended_at IS NOT NULL THEN RETURN 'ENDED '||r.actor_id; END IF;
 IF r.adds_to_job THEN
  IF LEAST(r.shift_until,r.valid_until)<=clock_timestamp() THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
  UPDATE medicuria_identity.grant_requests SET ended_by=p_by,ended_at=clock_timestamp() WHERE request_id=p_request;
  IF cardinality(medicuria_identity.assignment_permissions(p_cell,p_fac,r.actor_id))>0 THEN
   v_rev:=medicuria_identity.rebuild_assignment_grant(p_cell,p_fac,r.actor_id,p_by);
   INSERT INTO medicuria_identity.grant_revocation_reasons(cell_id,facility_id,actor_id,grant_revision,reason,admin_id) VALUES(p_cell,p_fac,r.actor_id,v_rev,btrim(p_reason),p_by);
  END IF;
  PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REVOKED',p_request,p_fac,r.actor_id,p_by);
  RETURN 'ENDED '||r.actor_id;
 END IF;
 -- Approved for a person without a staff account: the request is the whole grant.
 UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=grant_revision+1,revoked_at=clock_timestamp(),revoked_by=p_by,reviewed_at=clock_timestamp()
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=r.actor_id AND active AND source_ref='maker-checker:'||p_request::text RETURNING grant_revision INTO v_rev;
 -- Not approved, or replaced by a later access: this request gives nothing that could be ended.
 IF v_rev IS NULL THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.grant_requests SET ended_by=p_by,ended_at=clock_timestamp() WHERE request_id=p_request;
 INSERT INTO medicuria_identity.grant_revocation_reasons(cell_id,facility_id,actor_id,grant_revision,reason,admin_id) VALUES(p_cell,p_fac,r.actor_id,v_rev,btrim(p_reason),p_by);
 PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REVOKED',p_request,p_fac,r.actor_id,p_by);
 PERFORM medicuria_identity.rebuild_assignment_grant(p_cell,p_fac,r.actor_id,p_by);
 RETURN 'ENDED '||r.actor_id;
END $$;
-- The rights a job holds in its profile although they belong to another service than operations and clinical, and that service. only_here=false: a job
-- that has the right from its installed list keeps it, and another job gets it when an administrator adds it to the job.
CREATE OR REPLACE FUNCTION medicuria_identity.reserved_rights() RETURNS TABLE(pattern text,service text,only_here boolean) LANGUAGE sql IMMUTABLE AS $$
 VALUES('m34:activity\_%','-audit$',true),('programmes:followup:%','-programmes$',true),('m17:restricted\_specialty','-specialty$',true),
  ('m34:export\_review','-audit$',false),('m34:hold\_%','-audit$',false),('m34:retention\_review','-audit$',false),('m34:manifest\_read','-audit$',false),
  ('m32:read','-privacy$',false),('m32:erasure\_review','-privacy$',false),('m30:governance\_read','-content$',false)
$$;
CREATE OR REPLACE FUNCTION medicuria_identity.submit_grant_request_with_reason(p_request uuid,p_cell uuid,p_fac uuid,p_actor uuid,p_perms text[],p_from timestamptz,
 p_until timestamptz,p_valid_until timestamptz,p_maker uuid,p_reason text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_old text; v_known boolean;
BEGIN
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT reason INTO v_old FROM medicuria_identity.grant_requests WHERE request_id=p_request;
 v_known:=FOUND;
 -- A right that no service would be told about must not be promised: it is in no job's list and is none of the reserved ones.
 IF NOT v_known AND EXISTS(SELECT 1 FROM unnest(p_perms) x(p) WHERE NOT EXISTS(SELECT 1 FROM medicuria_identity.job_audience_access a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND x.p=ANY(a.permissions)) AND NOT EXISTS(SELECT 1 FROM medicuria_identity.reserved_rights() b WHERE x.p LIKE b.pattern))
  THEN RAISE EXCEPTION 'UNKNOWN_PERMISSION' USING ERRCODE='23514'; END IF;
 PERFORM medicuria_identity.submit_grant_request(p_request,p_cell,p_fac,p_actor,p_perms,p_from,p_until,p_valid_until,p_maker);
 IF v_known THEN
  IF v_old IS DISTINCT FROM btrim(p_reason) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
 ELSE UPDATE medicuria_identity.grant_requests SET reason=btrim(p_reason) WHERE request_id=p_request; END IF;
 RETURN p_request;
END $$;

-- ---- withdrawing a clinical privilege -------------------------------------------------------------------------------------------
ALTER TABLE medicuria_identity.clinical_privileges
 ADD COLUMN IF NOT EXISTS withdrawn_by uuid, ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz, ADD COLUMN IF NOT EXISTS withdraw_reason varchar(500);
ALTER TABLE medicuria_identity.clinical_privileges DROP CONSTRAINT IF EXISTS clinical_privileges_status_check;
ALTER TABLE medicuria_identity.clinical_privileges ADD CONSTRAINT clinical_privileges_status_check CHECK(status IN('PENDING','APPROVED','REJECTED','WITHDRAWN'));
ALTER TABLE medicuria_identity.clinical_privileges DROP CONSTRAINT IF EXISTS clinical_privileges_withdrawn;
ALTER TABLE medicuria_identity.clinical_privileges ADD CONSTRAINT clinical_privileges_withdrawn CHECK(
 (status='WITHDRAWN')=(withdrawn_by IS NOT NULL AND withdrawn_at IS NOT NULL AND withdraw_reason IS NOT NULL) AND (withdrawn_by IS NULL OR withdrawn_by<>subject_id));
-- The decision stays as it was written. One more step is possible: an approved privilege is withdrawn.
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_privilege_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.privilege_id,NEW.cell_id,NEW.facility_id,NEW.subject_id,NEW.procedure_code,NEW.credential_ref,NEW.evidence_ref,
  NEW.valid_from,NEW.valid_until,NEW.requested_by)
  IS DISTINCT FROM (OLD.privilege_id,OLD.cell_id,OLD.facility_id,OLD.subject_id,OLD.procedure_code,OLD.credential_ref,
  OLD.evidence_ref,OLD.valid_from,OLD.valid_until,OLD.requested_by) THEN
  RAISE EXCEPTION 'PRIVILEGE_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.status='APPROVED' AND NEW.status='WITHDRAWN' AND (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS NOT DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note) THEN
  RETURN NEW; END IF;
 IF OLD.status<>'PENDING' OR NEW.status='WITHDRAWN' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
-- Whoever asks for privileges or approves them may withdraw one: it only takes away.
CREATE OR REPLACE FUNCTION medicuria_identity.withdraw_clinical_privilege(p_cmd uuid,p_cell uuid,p_fac uuid,p_priv uuid,p_by uuid,p_reason text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE c medicuria_identity.clinical_privileges; prev text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 BEGIN PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'PRIV_REQUEST');
 EXCEPTION WHEN insufficient_privilege THEN PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'PRIV_APPROVE'); END;
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'PRIVILEGE_WITHDRAW');
 IF prev IS NOT NULL THEN PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_priv); RETURN prev; END IF;
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM medicuria_identity.clinical_privileges WHERE privilege_id=p_priv AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRIVILEGE_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF c.subject_id=p_by THEN RAISE EXCEPTION 'SELF_CHANGE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF c.status<>'APPROVED' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.clinical_privileges SET status='WITHDRAWN',withdrawn_by=p_by,withdrawn_at=clock_timestamp(),withdraw_reason=btrim(p_reason) WHERE privilege_id=p_priv;
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'PRIVILEGE_WITHDRAW',p_priv,'WITHDRAWN','PRIVILEGE_WITHDRAWN',p_priv,p_by,
  jsonb_build_object('subjectId',c.subject_id,'procedure',c.procedure_code,'reason',btrim(p_reason)));
END $$;

-- ---- the approver hears of a reactivation or a job change -----------------------------------------------------------------------
-- The outbox row carries the message, as for the other notices. An account made before the staff account pages has no person record, so no message:
-- it still waits on the approver's list.
CREATE OR REPLACE FUNCTION medicuria_identity.account_change_notice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people; v_event uuid; v_kind text; v_facts jsonb;
BEGIN
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE account_id=NEW.account_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 v_event:=gen_random_uuid(); v_kind:=medicuria_identity.access_approver(NEW.cell_id);
 v_facts:=jsonb_build_object('approver',v_kind,'request',NEW.kind,'person',o.given_name||' '||o.family_name,
  'reason',CASE WHEN TG_OP='INSERT' THEN NEW.reason ELSE NEW.decision_note END);
 IF TG_OP='INSERT' THEN
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(v_event,NEW.cell_id,NEW.facility_id,'ACCOUNT_CHANGE_WAITS',NEW.change_id,jsonb_build_object('changeId',NEW.change_id));
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   SELECT v_event,NEW.cell_id,NEW.facility_id,o.account_id,'REQUEST',x,NEW.proposed_by,
     v_facts||jsonb_build_object('sender',medicuria_identity.staff_person_name(NEW.cell_id,NEW.facility_id,NEW.proposed_by),'change',NEW.change_id)
    FROM medicuria_identity.staff_approvers(NEW.cell_id,NEW.facility_id,v_kind,ARRAY[NEW.proposed_by,o.subject_id]) x;
 ELSE
  UPDATE medicuria_identity.staff_notices SET status='NOT_NEEDED' WHERE account_id=o.account_id AND kind='REQUEST' AND status='PENDING' AND message_id IS NULL
   AND facts->>'change'=NEW.change_id::text;
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(v_event,NEW.cell_id,NEW.facility_id,'ACCOUNT_CHANGE_DECIDED',NEW.change_id,jsonb_build_object('changeId',NEW.change_id));
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   VALUES(v_event,NEW.cell_id,NEW.facility_id,o.account_id,'DECISION',NEW.proposed_by,NEW.decided_by,v_facts||jsonb_build_object(
    'sender',medicuria_identity.staff_person_name(NEW.cell_id,NEW.facility_id,NEW.decided_by),'outcome',CASE NEW.status WHEN 'APPLIED' THEN 'APPROVED' ELSE 'REFUSED' END));
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS account_change_waits ON medicuria_identity.m33_account_changes;
CREATE TRIGGER account_change_waits AFTER INSERT ON medicuria_identity.m33_account_changes FOR EACH ROW WHEN (NEW.status='PROPOSED')
 EXECUTE FUNCTION medicuria_identity.account_change_notice();
DROP TRIGGER IF EXISTS account_change_decided ON medicuria_identity.m33_account_changes;
CREATE TRIGGER account_change_decided AFTER UPDATE OF status ON medicuria_identity.m33_account_changes FOR EACH ROW WHEN (OLD.status='PROPOSED' AND NEW.status<>'PROPOSED')
 EXECUTE FUNCTION medicuria_identity.account_change_notice();

-- ---- emergency access: names, reason, and who hears that a review waits ---------------------------------------------------------
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_reviewers(p_cell uuid,p_fac uuid) RETURNS SETOF uuid LANGUAGE sql STABLE AS $$
 SELECT c.id FROM (SELECT a.actor_id AS id FROM medicuria_identity.bg_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.active AND a.valid_until>clock_timestamp()
    AND (a.can_review OR (a.reviews_by_setting AND medicuria_identity.bg_director_reviews(p_cell,p_fac,a.actor_id)))
   UNION SELECT s.actor_id FROM medicuria_identity.staff_assignments s WHERE s.cell_id=p_cell AND s.facility_id=p_fac AND s.status='ACTIVE'
    AND medicuria_identity.bg_director_reviews(p_cell,p_fac,s.actor_id)) c
$$;
-- As in break_glass_review_notice_v1.sql; only the list of reviewers comes from the function above.
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_notices(p_cell uuid) RETURNS void LANGUAGE plpgsql AS $$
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
  CROSS JOIN LATERAL medicuria_identity.emergency_reviewers(p_cell,w.facility_id) r(actor_id)
  WHERE r.actor_id<>w.actor_id AND NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_notices n WHERE n.event_id=w.event AND n.recipient=r.actor_id)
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
-- Who used the access, by name, for a permitted viewer. The reason is about a patient: only a person who may review that line reads it.
CREATE OR REPLACE FUNCTION medicuria_identity.read_break_glass_people(p_cell uuid,p_fac uuid,p_reader uuid,p_limit integer DEFAULT 100)
RETURNS TABLE(grant_id uuid,actor_id uuid,actor_name text,reviewer_id uuid,reviewer_name text,reason text,may_review boolean)
LANGUAGE plpgsql STABLE AS $$
DECLARE v_reviews boolean;
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 BEGIN PERFORM medicuria_identity.bg_assert_authority(p_cell,p_fac,p_reader,'REVIEW'); v_reviews:=true;
 EXCEPTION WHEN insufficient_privilege THEN v_reviews:=false; END;
 IF NOT v_reviews AND NOT EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_reader AND a.active AND a.valid_until>clock_timestamp() AND a.can_view_overview) THEN
  RAISE EXCEPTION 'AUTHORITY_DENIED:OVERVIEW' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit<1 OR p_limit>500 THEN RAISE EXCEPTION 'INVALID_LIMIT' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT q.grant_id,q.actor_id,medicuria_identity.staff_person_name(p_cell,p_fac,q.actor_id),q.reviewed_by,medicuria_identity.staff_person_name(p_cell,p_fac,q.reviewed_by),
  CASE WHEN v_reviews THEN q.reason::text END,v_reviews AND q.actor_id<>p_reader AND q.review_status='PENDING' AND NOT q.currently_active
  FROM medicuria_identity.break_glass_review_queue q WHERE q.cell_id=p_cell AND q.facility_id=p_fac ORDER BY q.granted_at DESC LIMIT p_limit;
END $$;

-- ---- rights a hospital may give to a job of its choice --------------------------------------------------------------------------
-- As in job_roles_reserved_rights_v1.sql, with the list of reserved_rights(). Used for who approves evidence exports, holds and disposal, erasures, and
-- who reads module competency. A right of a running request goes to every service that some job of the hospital uses it in.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_audience_rights(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS TABLE(audience text,permissions text[])
LANGUAGE sql STABLE AS $$
 WITH mine AS MATERIALIZED (SELECT medicuria_identity.person_permissions(p_cell,p_fac,p_actor) AS perms),
 by_profile AS (SELECT * FROM medicuria_identity.reserved_rights()),
 extra AS (SELECT DISTINCT x.p FROM medicuria_identity.running_requests(p_cell,p_fac,p_actor) r CROSS JOIN LATERAL unnest(r.permissions) x(p)),
 held AS (
  SELECT x.audience::text AS audience,x.permissions FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.job_audience_access x ON x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.profile_code=a.profile_code AND (a.department_head OR NOT x.department_head)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()),
 added AS (
  SELECT (SELECT min(x.audience::text) FROM medicuria_identity.job_audience_access x WHERE x.cell_id=p_cell AND x.facility_id=p_fac AND x.audience ~ b.service) AS audience,
   ARRAY(SELECT p FROM mine CROSS JOIN LATERAL unnest(mine.perms) p WHERE p LIKE b.pattern) AS permissions
   FROM by_profile b WHERE EXISTS(SELECT 1 FROM held)
  UNION ALL SELECT DISTINCT x.audience::text,ARRAY[e.p] FROM extra e JOIN medicuria_identity.job_audience_access x
   ON x.cell_id=p_cell AND x.facility_id=p_fac AND e.p=ANY(x.permissions) WHERE EXISTS(SELECT 1 FROM held)),
 every AS (SELECT * FROM held UNION ALL SELECT * FROM added WHERE added.audience IS NOT NULL AND cardinality(added.permissions)>0)
 SELECT h.audience,COALESCE(array_agg(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL
   AND EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=p AND c.active)
   AND ((h.audience !~ '-(operations|clinical)$' AND NOT EXISTS(SELECT 1 FROM by_profile b WHERE b.only_here AND p LIKE b.pattern)) OR p=ANY(mine.perms))),'{}')
  FROM every h CROSS JOIN mine LEFT JOIN LATERAL unnest(h.permissions) p ON true GROUP BY h.audience
$$;

-- ---- owner's rights, and who may call ------------------------------------------------------------------------------------------
DO $f$
DECLARE s text; part text[];
BEGIN
 -- signature|roles that may call it. Without a role: internal.
 FOREACH s IN ARRAY ARRAY[
  'set_access_deciders(uuid,text,boolean)|m33_screens_runtime','access_approver(uuid)|','access_may_approve(uuid,uuid,uuid)|m33_screens_runtime,admin_runtime',
  'access_may_end(uuid,uuid,uuid)|','bg_director_reviews(uuid,uuid,uuid)|','access_authorities(uuid,uuid,uuid)|m33_screens_runtime,admin_runtime,break_glass_runtime',
  'access_decision_block(uuid,uuid,uuid,uuid,uuid)|m33_screens_runtime','access_people(uuid,uuid,uuid)|m33_screens_runtime','session_list_reader(uuid,uuid,uuid)|m33_screens_runtime',
  'end_sign_in(uuid,uuid,uuid,uuid,uuid,text)|m33_screens_runtime','end_access_held(uuid,uuid,uuid,uuid,text)|','revoke_workforce_grant(uuid,uuid,uuid,uuid)|admin_runtime','revoke_workforce_grant_with_reason(uuid,uuid,uuid,uuid,text)|admin_runtime,m33_screens_runtime',
  'running_requests(uuid,uuid,uuid)|','person_permissions(uuid,uuid,uuid)|','person_access_until(uuid,uuid,uuid)|','reserved_rights()|',
  'rebuild_assignment_grant(uuid,uuid,uuid,uuid)|','staff_access_current(uuid,uuid)|','decide_grant_request(uuid,uuid,boolean)|admin_runtime',
  'renew_ended_access(uuid)|m33_screens_runtime',
  'end_requested_access(uuid,uuid,uuid,uuid,text)|m33_screens_runtime','submit_grant_request_with_reason(uuid,uuid,uuid,uuid,text[],timestamptz,timestamptz,timestamptz,uuid,text)|admin_runtime',
  'withdraw_clinical_privilege(uuid,uuid,uuid,uuid,uuid,text)|m33_screens_runtime','account_change_notice()|','emergency_reviewers(uuid,uuid)|','emergency_review_notices(uuid)|',
  'read_break_glass_people(uuid,uuid,uuid,integer)|bg_overview_reader,break_glass_runtime'] LOOP
  part:=string_to_array(s,'|');
  EXECUTE format('ALTER FUNCTION medicuria_identity.%s SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp',part[1]);
  EXECUTE format('REVOKE ALL ON FUNCTION medicuria_identity.%s FROM PUBLIC',part[1]);
  IF part[2]<>'' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION medicuria_identity.%s TO medicuria_identity_%s',part[1],replace(part[2],',',',medicuria_identity_')); END IF;
 END LOOP;
END $f$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_audience_rights(uuid,uuid,uuid) FROM PUBLIC;
DROP POLICY IF EXISTS m33_session_administration_scope ON medicuria_identity.staff_session_registry;
CREATE POLICY m33_session_administration_scope ON medicuria_identity.staff_session_registry
 AS RESTRICTIVE FOR SELECT TO medicuria_identity_m33_screens_runtime
 USING (facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
  AND medicuria_identity.session_list_reader(cell_id,facility_id,NULLIF(current_setting('medicuria.actor',true),'')::uuid));
COMMIT;
