-- MEDICURIA M33 — workforce grant administration: maker-checker, revocation,
-- shift-bounded grants and a hash-chained admin audit.
-- Authority source for medicuria_operations.workforce_grants (V002, runtime read-only).
-- This script defines NO authentication provider and NO issuer; the acting admin id is
-- a parameter that the P03 identity service (Issue #145) must supply from a verified
-- session. Nothing is seeded: no authorities, no permission catalog, no staff.
-- Fail closed: no authority row / unknown permission / missing scope GUC => rejection.
-- Apply as a non-superuser owner role; the DBA pre-creates the NOLOGIN runtime role.
BEGIN;
DO $roles$
BEGIN
 IF to_regnamespace('medicuria_identity') IS NULL THEN
  RAISE EXCEPTION 'schema medicuria_identity must exist (created by the P03 identity scripts)';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_runtime'
   AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper) THEN
  RAISE EXCEPTION 'role medicuria_identity_admin_runtime must pre-exist as restricted NOLOGIN (DBA step)';
 END IF;
END $roles$;

CREATE TABLE IF NOT EXISTS medicuria_identity.admin_authorities(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, admin_id uuid NOT NULL,
 can_request boolean NOT NULL DEFAULT false,
 can_approve boolean NOT NULL DEFAULT false,
 can_revoke boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT false,
 valid_until timestamptz NOT NULL,
 PRIMARY KEY(cell_id,facility_id,admin_id));
CREATE TABLE IF NOT EXISTS medicuria_identity.permission_catalog(
 cell_id uuid NOT NULL, permission varchar(96) NOT NULL CHECK(permission ~ '^[a-z][a-z0-9_.:-]{1,95}$'),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(cell_id,permission));
CREATE TABLE IF NOT EXISTS medicuria_identity.workforce_grants(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 grant_revision bigint NOT NULL CHECK(grant_revision>=1),
 permissions text[] NOT NULL CHECK(array_length(permissions,1) BETWEEN 1 AND 128),
 active boolean NOT NULL,
 shift_from timestamptz NOT NULL, shift_until timestamptz NOT NULL, valid_until timestamptz NOT NULL,
 approved_by uuid NOT NULL, source_ref varchar(160) NOT NULL CHECK(source_ref<>''),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_at timestamptz, revoked_by uuid,
 PRIMARY KEY(cell_id,facility_id,actor_id),
 CHECK(shift_until>shift_from AND valid_until>shift_from),
 CHECK(approved_by<>actor_id),
 CHECK((active AND revoked_at IS NULL) OR NOT active));
CREATE TABLE IF NOT EXISTS medicuria_identity.grant_requests(
 request_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 permissions text[] NOT NULL CHECK(array_length(permissions,1) BETWEEN 1 AND 128),
 shift_from timestamptz NOT NULL, shift_until timestamptz NOT NULL, valid_until timestamptz NOT NULL,
 requested_by uuid NOT NULL,
 status varchar(12) NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','APPROVED','REJECTED')),
 decided_by uuid, decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(shift_until>shift_from AND valid_until>shift_from),
 CHECK(requested_by<>actor_id),
 CHECK(status='PENDING' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL AND decided_by<>requested_by AND decided_by<>actor_id)));
CREATE TABLE IF NOT EXISTS medicuria_identity.admin_audit(
 cell_id uuid NOT NULL, seq bigint NOT NULL CHECK(seq>=1),
 kind varchar(32) NOT NULL CHECK(kind IN('GRANT_REQUESTED','GRANT_APPROVED','GRANT_REJECTED','GRANT_REVOKED')),
 request_id uuid, facility_id uuid NOT NULL, actor_id uuid NOT NULL, admin_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 prev_hash char(64) NOT NULL, entry_hash char(64) NOT NULL CHECK(entry_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(cell_id,seq));

CREATE OR REPLACE FUNCTION medicuria_identity.admin_audit_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'admin_audit is append-only'; END $$;
DROP TRIGGER IF EXISTS admin_audit_no_change ON medicuria_identity.admin_audit;
CREATE TRIGGER admin_audit_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_identity.admin_audit
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.admin_audit_immutable();
CREATE OR REPLACE FUNCTION medicuria_identity.no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'deletion forbidden; revoke instead'; END $$;
DROP TRIGGER IF EXISTS grants_no_delete ON medicuria_identity.workforce_grants;
CREATE TRIGGER grants_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.workforce_grants
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.no_delete();
DROP TRIGGER IF EXISTS requests_no_delete ON medicuria_identity.grant_requests;
CREATE TRIGGER requests_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.grant_requests
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.no_delete();

-- Scope guard: cell+facility must equal the transaction scope (fail closed when unset).
CREATE OR REPLACE FUNCTION medicuria_identity.assert_scope(p_cell uuid,p_fac uuid) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid
  OR p_fac IS DISTINCT FROM NULLIF(current_setting('medicuria.facility',true),'')::uuid THEN
  RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.assert_authority(p_cell uuid,p_fac uuid,p_admin uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.admin_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_admin AND a.active
    AND a.valid_until>clock_timestamp()
    AND CASE p_cap WHEN 'REQUEST' THEN a.can_request WHEN 'APPROVE' THEN a.can_approve
         WHEN 'REVOKE' THEN a.can_revoke ELSE false END) THEN
  RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.append_admin_audit(p_cell uuid,p_kind text,p_req uuid,
 p_fac uuid,p_actor uuid,p_admin uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE v_seq bigint; v_prev char(64); v_now timestamptz:=clock_timestamp();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('m33audit:'||p_cell::text,0));
 SELECT seq,entry_hash INTO v_seq,v_prev FROM medicuria_identity.admin_audit
  WHERE cell_id=p_cell ORDER BY seq DESC LIMIT 1;
 v_seq:=COALESCE(v_seq,0)+1; v_prev:=COALESCE(v_prev,repeat('0',64));
 INSERT INTO medicuria_identity.admin_audit VALUES(p_cell,v_seq,p_kind,p_req,p_fac,p_actor,p_admin,v_now,v_prev,
  encode(sha256(convert_to(concat_ws('|',v_prev,p_cell,v_seq,p_kind,COALESCE(p_req::text,''),p_fac,p_actor,p_admin,
   extract(epoch FROM v_now)::text),'UTF8')),'hex'));
END $$;

-- Maker step. Idempotent on request_id (identical replay returns; differing replay rejected).
CREATE OR REPLACE FUNCTION medicuria_identity.submit_grant_request(p_request uuid,p_cell uuid,p_fac uuid,
 p_actor uuid,p_perms text[],p_from timestamptz,p_until timestamptz,p_valid_until timestamptz,p_maker uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_old medicuria_identity.grant_requests; v_bad int;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_maker,'REQUEST');
 SELECT * INTO v_old FROM medicuria_identity.grant_requests WHERE request_id=p_request;
 IF FOUND THEN
  IF v_old.cell_id=p_cell AND v_old.facility_id=p_fac AND v_old.actor_id=p_actor AND v_old.requested_by=p_maker
   AND v_old.permissions=p_perms AND v_old.shift_from=p_from AND v_old.shift_until=p_until
   AND v_old.valid_until=p_valid_until THEN RETURN p_request; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
 END IF;
 IF p_actor=p_maker THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO v_bad FROM unnest(p_perms) AS x(p)
  WHERE NOT EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c
   WHERE c.cell_id=p_cell AND c.permission=x.p AND c.active);
 IF v_bad>0 OR p_perms IS NULL THEN RAISE EXCEPTION 'UNKNOWN_PERMISSION' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_identity.grant_requests(request_id,cell_id,facility_id,actor_id,permissions,shift_from,
  shift_until,valid_until,requested_by) VALUES(p_request,p_cell,p_fac,p_actor,p_perms,p_from,p_until,p_valid_until,p_maker);
 PERFORM medicuria_identity.append_admin_audit(p_cell,'GRANT_REQUESTED',p_request,p_fac,p_actor,p_maker);
 RETURN p_request;
END $$;

-- Checker step. Distinct from maker and from the grantee; approval upserts the grant with revision+1.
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

-- Immediate single-admin revocation (fail-safe direction needs no second approver).
CREATE OR REPLACE FUNCTION medicuria_identity.revoke_workforce_grant(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid)
RETURNS bigint LANGUAGE plpgsql AS $$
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
END $$;

-- Fail-closed evaluation: true only for an active, unrevoked grant inside shift and validity.
CREATE OR REPLACE FUNCTION medicuria_identity.grant_effective(p_cell uuid,p_fac uuid,p_actor uuid,p_perm text,p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT COALESCE((SELECT g.active AND g.revoked_at IS NULL AND p_perm=ANY(g.permissions)
   AND p_at>=g.shift_from AND p_at<g.shift_until AND p_at<g.valid_until
  FROM medicuria_identity.workforce_grants g
  WHERE g.cell_id=p_cell AND g.facility_id=p_fac AND g.actor_id=p_actor),false) $$;

-- Feed shape of medicuria_operations.workforce_grants (V002) for the authority sync.
CREATE OR REPLACE VIEW medicuria_identity.workforce_grants_feed WITH (security_invoker=true) AS
 SELECT cell_id,facility_id,actor_id,grant_revision,permissions,(active AND revoked_at IS NULL) AS active,
  shift_from,shift_until,valid_until,approved_by,source_ref,reviewed_at FROM medicuria_identity.workforce_grants;

DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['admin_authorities','permission_catalog','workforce_grants','grant_requests','admin_audit']
 LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('GRANT SELECT ON medicuria_identity.%I TO medicuria_identity_admin_runtime',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_admin_runtime;
GRANT SELECT ON medicuria_identity.workforce_grants_feed TO medicuria_identity_admin_runtime;
-- Runtime has no direct DML: it reaches writes only through these SECURITY DEFINER-free
-- functions would still need DML, so they are SECURITY DEFINER owned by the owner role.
ALTER FUNCTION medicuria_identity.submit_grant_request(uuid,uuid,uuid,uuid,text[],timestamptz,timestamptz,timestamptz,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
ALTER FUNCTION medicuria_identity.decide_grant_request(uuid,uuid,boolean) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
ALTER FUNCTION medicuria_identity.revoke_workforce_grant(uuid,uuid,uuid,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
ALTER FUNCTION medicuria_identity.append_admin_audit(uuid,text,uuid,uuid,uuid,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
REVOKE ALL ON FUNCTION medicuria_identity.append_admin_audit(uuid,text,uuid,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.submit_grant_request(uuid,uuid,uuid,uuid,text[],timestamptz,timestamptz,timestamptz,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.decide_grant_request(uuid,uuid,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.revoke_workforce_grant(uuid,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.submit_grant_request(uuid,uuid,uuid,uuid,text[],timestamptz,timestamptz,timestamptz,uuid) TO medicuria_identity_admin_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.decide_grant_request(uuid,uuid,boolean) TO medicuria_identity_admin_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.revoke_workforce_grant(uuid,uuid,uuid,uuid) TO medicuria_identity_admin_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.grant_effective(uuid,uuid,uuid,text,timestamptz) TO medicuria_identity_admin_runtime;
COMMIT;
