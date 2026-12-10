-- MEDICURIA M33 additive: job assignments (docs/specs/SPEC-job-roles.md). Apply after hospital_role_profiles_v2.sql
-- as the same non-superuser owner role. Seeds nothing. Safe to apply again.
--
-- A job is a role profile (hospital_role_profiles_v1.sql). This file adds what was missing between a job and a person:
--   staff_assignments     person + job + department (+ ward, + department head) for a period, proposed by one administrator
--                         and approved by another;
--   job_head_permissions  the extra approval permissions a department head of that job receives;
--   job_conflicts         pairs of jobs one person may not hold together (a hospital setting).
-- When an assignment is approved or ended, the person's single row in workforce_grants is rebuilt from the jobs they hold
-- at that moment. Services keep reading workforce_grants exactly as before; nothing in them changes.
-- The grant is valid until the EARLIEST end of the person's assignments, so access can end early but never late;
-- refresh_assignment_grant rebuilds it after an assignment has run out.
-- Assignment events are written to the existing admin audit chain as grant events carrying the assignment id.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.role_profiles') IS NULL THEN RAISE EXCEPTION 'apply hospital_role_profiles_v1.sql first'; END IF;
END $g$;

CREATE TABLE IF NOT EXISTS medicuria_identity.staff_assignments(
 assignment_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 profile_code varchar(48) NOT NULL,
 department varchar(64) NOT NULL CHECK(department ~ '^[a-z][a-z0-9-]{1,63}$'),
 ward varchar(64) CHECK(ward IS NULL OR ward ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
 department_head boolean NOT NULL DEFAULT false,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 status varchar(12) NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','ACTIVE','REJECTED','ENDED')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, ended_by uuid, ended_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,profile_code) REFERENCES medicuria_identity.role_profiles(cell_id,facility_id,profile_code),
 CHECK(ends_at>starts_at),
 CHECK(requested_by<>actor_id),
 CHECK(status='PENDING' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL AND decided_by<>requested_by AND decided_by<>actor_id)),
 CHECK(status<>'ENDED' OR (ended_by IS NOT NULL AND ended_at IS NOT NULL)));
CREATE INDEX IF NOT EXISTS staff_assignments_actor ON medicuria_identity.staff_assignments(cell_id,facility_id,actor_id,status);
CREATE INDEX IF NOT EXISTS staff_assignments_job ON medicuria_identity.staff_assignments(cell_id,facility_id,profile_code,status);

CREATE TABLE IF NOT EXISTS medicuria_identity.job_head_permissions(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, profile_code varchar(48) NOT NULL,
 permissions text[] NOT NULL CHECK(array_length(permissions,1) BETWEEN 1 AND 64),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,profile_code),
 FOREIGN KEY(cell_id,facility_id,profile_code) REFERENCES medicuria_identity.role_profiles(cell_id,facility_id,profile_code));

CREATE TABLE IF NOT EXISTS medicuria_identity.job_conflicts(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 profile_a varchar(48) NOT NULL, profile_b varchar(48) NOT NULL,
 active boolean NOT NULL DEFAULT true, updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,profile_a,profile_b), CHECK(profile_a<profile_b));

DROP TRIGGER IF EXISTS staff_assignments_no_delete ON medicuria_identity.staff_assignments;
CREATE TRIGGER staff_assignments_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.staff_assignments
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.no_delete();

DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['staff_assignments','job_head_permissions','job_conflicts'] LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('GRANT SELECT ON medicuria_identity.%I TO medicuria_identity_admin_runtime',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_facility_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_facility_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;

-- The permissions a person holds right now through their jobs (empty when they hold none).
CREATE OR REPLACE FUNCTION medicuria_identity.assignment_permissions(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,medicuria_identity AS $$
 SELECT COALESCE(array_agg(DISTINCT x.p ORDER BY x.p),ARRAY[]::text[]) FROM medicuria_identity.staff_assignments a
  JOIN medicuria_identity.role_profiles r ON r.cell_id=a.cell_id AND r.facility_id=a.facility_id AND r.profile_code=a.profile_code AND r.active
  LEFT JOIN medicuria_identity.job_head_permissions h ON a.department_head AND h.cell_id=a.cell_id AND h.facility_id=a.facility_id AND h.profile_code=a.profile_code
  CROSS JOIN LATERAL unnest(r.permissions||COALESCE(h.permissions,ARRAY[]::text[])) x(p)
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE'
   AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()
   AND EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=x.p AND c.active)
$$;

-- Rebuilds the person's grant from the jobs they hold now. Internal: called by the functions below.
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
 IF array_length(v_perms,1)>128 THEN RAISE EXCEPTION 'TOO_MANY_PERMISSIONS' USING ERRCODE='23514'; END IF;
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

-- Maker step. Same request sent again returns; a different request under the same id is refused.
CREATE OR REPLACE FUNCTION medicuria_identity.propose_assignment(p_id uuid,p_cell uuid,p_fac uuid,p_actor uuid,p_code text,
 p_department text,p_ward text,p_head boolean,p_from timestamptz,p_until timestamptz,p_maker uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE o medicuria_identity.staff_assignments; v_other text;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_maker,'REQUEST');
 SELECT * INTO o FROM medicuria_identity.staff_assignments WHERE assignment_id=p_id;
 IF FOUND THEN
  IF o.cell_id=p_cell AND o.facility_id=p_fac AND o.actor_id=p_actor AND o.profile_code=p_code AND o.department=p_department
   AND o.ward IS NOT DISTINCT FROM p_ward AND o.department_head=p_head AND o.starts_at=p_from AND o.ends_at=p_until AND o.requested_by=p_maker THEN RETURN p_id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
 END IF;
 IF p_actor=p_maker THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.role_profiles WHERE cell_id=p_cell AND facility_id=p_fac AND profile_code=p_code AND active) THEN
  RAISE EXCEPTION 'JOB_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF p_until<=clock_timestamp() THEN RAISE EXCEPTION 'ASSIGNMENT_IN_THE_PAST' USING ERRCODE='23514'; END IF;
 SELECT a.profile_code INTO v_other FROM medicuria_identity.staff_assignments a
  JOIN medicuria_identity.job_conflicts c ON c.cell_id=a.cell_id AND c.facility_id=a.facility_id AND c.active
   AND c.profile_a=least(a.profile_code,p_code::varchar) AND c.profile_b=greatest(a.profile_code,p_code::varchar)
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status IN('PENDING','ACTIVE')
   AND a.ends_at>clock_timestamp() AND a.starts_at<p_until AND a.ends_at>p_from LIMIT 1;
 IF v_other IS NOT NULL THEN RAISE EXCEPTION 'JOB_CONFLICT:%',v_other USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_identity.staff_assignments(assignment_id,cell_id,facility_id,actor_id,profile_code,department,ward,department_head,starts_at,ends_at,requested_by)
  VALUES(p_id,p_cell,p_fac,p_actor,p_code,p_department,p_ward,p_head,p_from,p_until,p_maker);
 PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REQUESTED',p_id,p_fac,p_actor,p_maker);
 RETURN p_id;
END $$;

-- Checker step: a different administrator, and never the person concerned. Approval rebuilds the grant. Returns its revision (0 when rejected).
CREATE OR REPLACE FUNCTION medicuria_identity.decide_assignment(p_id uuid,p_checker uuid,p_approve boolean) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE a medicuria_identity.staff_assignments; v_new text:=CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REJECTED' END; v_rev bigint:=0;
BEGIN
 SELECT * INTO a FROM medicuria_identity.staff_assignments WHERE assignment_id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM medicuria_identity.assert_scope(a.cell_id,a.facility_id);
 PERFORM medicuria_identity.assert_authority(a.cell_id,a.facility_id,p_checker,'APPROVE');
 IF p_checker=a.requested_by OR p_checker=a.actor_id THEN RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF a.status<>'PENDING' THEN
  IF a.status=v_new AND a.decided_by=p_checker THEN
   RETURN COALESCE((SELECT grant_revision FROM medicuria_identity.workforce_grants WHERE cell_id=a.cell_id AND facility_id=a.facility_id AND actor_id=a.actor_id),0);
  END IF;
  RAISE EXCEPTION 'INVALID_TRANSITION:%->%',a.status,v_new USING ERRCODE='55000';
 END IF;
 IF p_approve AND a.ends_at<=clock_timestamp() THEN RAISE EXCEPTION 'REQUEST_EXPIRED' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.staff_assignments SET status=v_new,decided_by=p_checker,decided_at=clock_timestamp() WHERE assignment_id=p_id;
 IF p_approve THEN v_rev:=medicuria_identity.rebuild_assignment_grant(a.cell_id,a.facility_id,a.actor_id,p_checker); END IF;
 PERFORM medicuria_identity.append_admin_audit(a.cell_id,CASE WHEN p_approve THEN 'GRANT_APPROVED' ELSE 'GRANT_REJECTED' END,p_id,a.facility_id,a.actor_id,p_checker);
 RETURN v_rev;
END $$;

-- Ending takes one administrator (removing access needs no second approver). The grant is rebuilt at once.
CREATE OR REPLACE FUNCTION medicuria_identity.end_assignment(p_id uuid,p_cell uuid,p_fac uuid,p_admin uuid) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE a medicuria_identity.staff_assignments; v_rev bigint;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'REVOKE');
 SELECT * INTO a FROM medicuria_identity.staff_assignments WHERE assignment_id=p_id AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF a.actor_id=p_admin THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF a.status='ACTIVE' THEN
  UPDATE medicuria_identity.staff_assignments SET status='ENDED',ended_by=p_admin,ended_at=clock_timestamp() WHERE assignment_id=p_id;
  PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REVOKED',p_id,p_fac,a.actor_id,p_admin);
 ELSIF a.status<>'ENDED' THEN RAISE EXCEPTION 'INVALID_TRANSITION:%->ENDED',a.status USING ERRCODE='55000';
 END IF;
 v_rev:=medicuria_identity.rebuild_assignment_grant(p_cell,p_fac,a.actor_id,p_admin);
 RETURN v_rev;
END $$;

-- After an assignment has run out, or a job's permissions were changed: rebuild one person's grant.
CREATE OR REPLACE FUNCTION medicuria_identity.refresh_assignment_grant(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'APPROVE');
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND status IN('ACTIVE','ENDED')) THEN
  RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 RETURN medicuria_identity.rebuild_assignment_grant(p_cell,p_fac,p_actor,p_admin);
END $$;

-- Hospital settings: which pairs of jobs one person may not hold, and what a department head of a job may additionally do.
CREATE OR REPLACE FUNCTION medicuria_identity.save_job_conflict(p_cell uuid,p_fac uuid,p_admin uuid,p_a text,p_b text,p_active boolean) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'APPROVE');
 IF p_a=p_b THEN RAISE EXCEPTION 'SAME_JOB' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_identity.job_conflicts(cell_id,facility_id,profile_a,profile_b,active,updated_by)
  VALUES(p_cell,p_fac,least(p_a,p_b),greatest(p_a,p_b),p_active,p_admin)
 ON CONFLICT(cell_id,facility_id,profile_a,profile_b) DO UPDATE SET active=EXCLUDED.active,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp();
 PERFORM medicuria_identity.append_admin_audit(p_cell,'PROFILE_SAVED',NULL,p_fac,p_admin,p_admin);
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.save_job_head_permissions(p_cell uuid,p_fac uuid,p_admin uuid,p_code text,p_permissions text[]) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'APPROVE');
 IF EXISTS(SELECT 1 FROM unnest(p_permissions) x(p) WHERE NOT EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=x.p AND c.active)) THEN
  RAISE EXCEPTION 'UNKNOWN_PERMISSION' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_identity.job_head_permissions(cell_id,facility_id,profile_code,permissions,updated_by) VALUES(p_cell,p_fac,p_code,p_permissions,p_admin)
 ON CONFLICT(cell_id,facility_id,profile_code) DO UPDATE SET permissions=EXCLUDED.permissions,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp();
 PERFORM medicuria_identity.append_admin_audit(p_cell,'PROFILE_SAVED',NULL,p_fac,p_admin,p_admin);
END $$;

DO $f$
DECLARE s text;
BEGIN
 FOREACH s IN ARRAY ARRAY[
  'assignment_permissions(uuid,uuid,uuid)','rebuild_assignment_grant(uuid,uuid,uuid,uuid)',
  'propose_assignment(uuid,uuid,uuid,uuid,text,text,text,boolean,timestamptz,timestamptz,uuid)','decide_assignment(uuid,uuid,boolean)',
  'end_assignment(uuid,uuid,uuid,uuid)','refresh_assignment_grant(uuid,uuid,uuid,uuid)',
  'save_job_conflict(uuid,uuid,uuid,text,text,boolean)','save_job_head_permissions(uuid,uuid,uuid,text,text[])'] LOOP
  EXECUTE 'ALTER FUNCTION medicuria_identity.'||s||' SECURITY DEFINER';
  EXECUTE 'REVOKE ALL ON FUNCTION medicuria_identity.'||s||' FROM PUBLIC';
  IF s NOT LIKE 'rebuild_%' THEN EXECUTE 'GRANT EXECUTE ON FUNCTION medicuria_identity.'||s||' TO medicuria_identity_admin_runtime'; END IF;
 END LOOP;
END $f$;
COMMIT;
