-- MEDICURIA M33 -- break-glass / emergency access (Architecture v2.1 s.23: named accounts, minimum
-- scope, 30-minute grant, mandatory reason, durable local audit, review by the next staffed shift).
-- ADDITIVE: does not touch workforce_grant_admin_v1.sql. Own tables, own hash-chained audit.
-- This script has NO authentication and NO patient-record disclosure logic. It records an
-- auditable, time-boxed permission that existing authorization layers may consult through
-- medicuria_identity.break_glass_effective(). The acting actor id is a parameter that the P03
-- identity service must supply from a verified session. Nothing is seeded: no authorities, no
-- eligible-permission list, no review shifts (all are configuration owned by the hospital).
-- Fail closed: no scope GUC / no authority / permission not eligible / no grant => denied.
-- Apply as a non-superuser owner role; the DBA pre-creates the NOLOGIN runtime role
-- medicuria_identity_break_glass_runtime (NOBYPASSRLS). Runtime has SELECT + EXECUTE only.
BEGIN;
DO $roles$
BEGIN
 IF to_regnamespace('medicuria_identity') IS NULL THEN
  RAISE EXCEPTION 'schema medicuria_identity must exist (created by the P03 identity scripts)';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_break_glass_runtime'
   AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper) THEN
  RAISE EXCEPTION 'role medicuria_identity_break_glass_runtime must pre-exist as restricted NOLOGIN (DBA step)';
 END IF;
END $roles$;

-- Hospital-owned configuration (written by the owner/DBA process, read-only to runtime).
CREATE TABLE IF NOT EXISTS medicuria_identity.bg_authorities(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 can_request boolean NOT NULL DEFAULT false,   -- named account may open its own break-glass grant
 can_review boolean NOT NULL DEFAULT false,    -- security/clinical reviewer (also may revoke)
 active boolean NOT NULL DEFAULT false,
 valid_until timestamptz NOT NULL,
 PRIMARY KEY(cell_id,facility_id,actor_id));
CREATE TABLE IF NOT EXISTS medicuria_identity.bg_eligible_permissions(
 cell_id uuid NOT NULL, permission varchar(96) NOT NULL CHECK(permission ~ '^[a-z][a-z0-9_.:-]{1,95}$'),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(cell_id,permission));
CREATE TABLE IF NOT EXISTS medicuria_identity.bg_review_shifts(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, shift_id uuid NOT NULL,
 shift_from timestamptz NOT NULL, shift_until timestamptz NOT NULL,
 staffed boolean NOT NULL DEFAULT true,
 PRIMARY KEY(cell_id,facility_id,shift_id), CHECK(shift_until>shift_from));

CREATE TABLE IF NOT EXISTS medicuria_identity.break_glass_grants(
 grant_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 permissions text[] NOT NULL CHECK(array_length(permissions,1)>=1),
 resource_ref varchar(160) CHECK(resource_ref IS NULL OR btrim(resource_ref)<>''),  -- opaque, no PII
 reason varchar(1000) NOT NULL CHECK(btrim(reason)<>''),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz, revoked_by uuid,
 review_status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(review_status IN('PENDING','ACCEPTED','ESCALATED')),
 reviewed_by uuid, reviewed_at timestamptz, review_note varchar(1000),
 CHECK(expires_at=granted_at+interval '30 minutes'),
 CHECK((revoked_at IS NULL)=(revoked_by IS NULL)),
 CHECK(review_status='PENDING' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND reviewed_by<>actor_id)),
 CHECK(review_status<>'ESCALATED' OR (review_note IS NOT NULL AND btrim(review_note)<>'')));
CREATE TABLE IF NOT EXISTS medicuria_identity.break_glass_uses(
 use_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL, grant_id uuid,
 permission varchar(96) NOT NULL, resource_ref varchar(160),
 outcome varchar(8) NOT NULL CHECK(outcome IN('ALLOWED','DENIED')),
 correlation varchar(128), used_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE IF NOT EXISTS medicuria_identity.break_glass_audit(
 cell_id uuid NOT NULL, seq bigint NOT NULL CHECK(seq>=1),
 kind varchar(24) NOT NULL CHECK(kind IN('BG_REQUESTED','BG_USED','BG_USE_DENIED','BG_REVOKED','BG_REVIEW_ACCEPTED','BG_REVIEW_ESCALATED')),
 grant_id uuid, facility_id uuid NOT NULL, actor_id uuid NOT NULL, by_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 prev_hash char(64) NOT NULL, entry_hash char(64) NOT NULL CHECK(entry_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(cell_id,seq));

CREATE OR REPLACE FUNCTION medicuria_identity.bg_audit_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'break_glass_audit is append-only'; END $$;
DROP TRIGGER IF EXISTS bg_audit_no_change ON medicuria_identity.break_glass_audit;
CREATE TRIGGER bg_audit_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_identity.break_glass_audit
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.bg_audit_immutable();
DROP TRIGGER IF EXISTS bg_uses_no_change ON medicuria_identity.break_glass_uses;
CREATE TRIGGER bg_uses_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_identity.break_glass_uses
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.bg_audit_immutable();
CREATE OR REPLACE FUNCTION medicuria_identity.bg_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'deletion forbidden; revoke or review instead'; END $$;
DROP TRIGGER IF EXISTS bg_grants_no_delete ON medicuria_identity.break_glass_grants;
CREATE TRIGGER bg_grants_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.break_glass_grants
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.bg_no_delete();
-- A grant can never be extended or rewritten: only revocation and the one-way review fields may change.
CREATE OR REPLACE FUNCTION medicuria_identity.bg_grant_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.grant_id,NEW.cell_id,NEW.facility_id,NEW.actor_id,NEW.permissions,NEW.resource_ref,NEW.reason,NEW.granted_at,NEW.expires_at)
   IS DISTINCT FROM (OLD.grant_id,OLD.cell_id,OLD.facility_id,OLD.actor_id,OLD.permissions,OLD.resource_ref,OLD.reason,OLD.granted_at,OLD.expires_at) THEN
  RAISE EXCEPTION 'GRANT_IMMUTABLE: break-glass grants cannot be extended or altered' USING ERRCODE='55000'; END IF;
 IF OLD.revoked_at IS NOT NULL AND (NEW.revoked_at,NEW.revoked_by) IS DISTINCT FROM (OLD.revoked_at,OLD.revoked_by) THEN
  RAISE EXCEPTION 'GRANT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.review_status<>'PENDING' AND (NEW.review_status,NEW.reviewed_by,NEW.reviewed_at,NEW.review_note)
   IS DISTINCT FROM (OLD.review_status,OLD.reviewed_by,OLD.reviewed_at,OLD.review_note) THEN
  RAISE EXCEPTION 'REVIEW_FINAL' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bg_grant_guard ON medicuria_identity.break_glass_grants;
CREATE TRIGGER bg_grant_guard BEFORE UPDATE ON medicuria_identity.break_glass_grants
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.bg_grant_guard();

CREATE OR REPLACE FUNCTION medicuria_identity.bg_assert_scope(p_cell uuid,p_fac uuid) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid
  OR p_fac IS DISTINCT FROM NULLIF(current_setting('medicuria.facility',true),'')::uuid THEN
  RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.bg_assert_authority(p_cell uuid,p_fac uuid,p_who uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who AND a.active
    AND a.valid_until>clock_timestamp()
    AND CASE p_cap WHEN 'REQUEST' THEN a.can_request WHEN 'REVIEW' THEN a.can_review ELSE false END) THEN
  RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.bg_append_audit(p_cell uuid,p_kind text,p_grant uuid,
 p_fac uuid,p_actor uuid,p_by uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE v_seq bigint; v_prev char(64); v_now timestamptz:=clock_timestamp();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('m33bgaudit:'||p_cell::text,0));
 SELECT seq,entry_hash INTO v_seq,v_prev FROM medicuria_identity.break_glass_audit
  WHERE cell_id=p_cell ORDER BY seq DESC LIMIT 1;
 v_seq:=COALESCE(v_seq,0)+1; v_prev:=COALESCE(v_prev,repeat('0',64));
 INSERT INTO medicuria_identity.break_glass_audit VALUES(p_cell,v_seq,p_kind,p_grant,p_fac,p_actor,p_by,v_now,v_prev,
  encode(sha256(convert_to(concat_ws('|',v_prev,p_cell,v_seq,p_kind,COALESCE(p_grant::text,''),p_fac,p_actor,p_by,
   extract(epoch FROM v_now)::text),'UTF8')),'hex'));
END $$;

-- Open a grant for the named actor itself. Starts now, lasts exactly 30 minutes, never extendable.
-- Idempotent on p_grant (identical replay returns; differing replay rejected).
CREATE OR REPLACE FUNCTION medicuria_identity.request_break_glass(p_grant uuid,p_cell uuid,p_fac uuid,p_actor uuid,
 p_perms text[],p_reason text,p_resource_ref text DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql AS $$
DECLARE v_old medicuria_identity.break_glass_grants; v_now timestamptz:=clock_timestamp();
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.bg_assert_authority(p_cell,p_fac,p_actor,'REQUEST');
 PERFORM pg_advisory_xact_lock(hashtextextended('m33bgactor:'||p_cell::text||p_actor::text,0));
 SELECT * INTO v_old FROM medicuria_identity.break_glass_grants WHERE grant_id=p_grant;
 IF FOUND THEN
  IF v_old.cell_id=p_cell AND v_old.facility_id=p_fac AND v_old.actor_id=p_actor AND v_old.permissions=p_perms
   AND v_old.reason=p_reason AND v_old.resource_ref IS NOT DISTINCT FROM p_resource_ref THEN RETURN v_old.expires_at; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
 END IF;
 IF p_reason IS NULL OR btrim(p_reason)='' THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='23514'; END IF;
 IF p_perms IS NULL OR COALESCE(array_length(p_perms,1),0)<1 THEN RAISE EXCEPTION 'SCOPE_REQUIRED' USING ERRCODE='23514'; END IF;
 IF (SELECT count(DISTINCT x) FROM unnest(p_perms) x)<>array_length(p_perms,1) THEN
  RAISE EXCEPTION 'DUPLICATE_PERMISSION' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_perms) AS x(p) WHERE x.p IS NULL OR NOT EXISTS(
   SELECT 1 FROM medicuria_identity.bg_eligible_permissions e WHERE e.cell_id=p_cell AND e.permission=x.p AND e.active)) THEN
  RAISE EXCEPTION 'PERMISSION_NOT_ELIGIBLE' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_identity.break_glass_grants g WHERE g.cell_id=p_cell AND g.facility_id=p_fac
   AND g.actor_id=p_actor AND g.revoked_at IS NULL AND g.expires_at>v_now) THEN
  RAISE EXCEPTION 'ACTIVE_GRANT_EXISTS: a break-glass grant cannot be extended or stacked' USING ERRCODE='55000'; END IF;
 INSERT INTO medicuria_identity.break_glass_grants(grant_id,cell_id,facility_id,actor_id,permissions,resource_ref,reason,granted_at,expires_at)
  VALUES(p_grant,p_cell,p_fac,p_actor,p_perms,p_resource_ref,p_reason,v_now,v_now+interval '30 minutes');
 PERFORM medicuria_identity.bg_append_audit(p_cell,'BG_REQUESTED',p_grant,p_fac,p_actor,p_actor);
 RETURN v_now+interval '30 minutes';
END $$;

-- Fail-closed evaluation consulted by existing authorization layers. No side effects.
CREATE OR REPLACE FUNCTION medicuria_identity.break_glass_effective(p_cell uuid,p_fac uuid,p_actor uuid,p_perm text,
 p_at timestamptz,p_resource_ref text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT COALESCE((SELECT bool_or(g.revoked_at IS NULL AND p_perm=ANY(g.permissions)
   AND p_at>=g.granted_at AND p_at<g.expires_at
   AND (g.resource_ref IS NULL OR g.resource_ref IS NOT DISTINCT FROM p_resource_ref))
  FROM medicuria_identity.break_glass_grants g
  WHERE g.cell_id=p_cell AND g.facility_id=p_fac AND g.actor_id=p_actor),false) $$;

-- Every use is audited, allowed or denied. Idempotent on p_use. Returns whether it was allowed.
CREATE OR REPLACE FUNCTION medicuria_identity.record_break_glass_use(p_use uuid,p_grant uuid,p_cell uuid,p_fac uuid,
 p_actor uuid,p_perm text,p_resource_ref text DEFAULT NULL,p_correlation text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_old medicuria_identity.break_glass_uses; v_ok boolean; v_now timestamptz:=clock_timestamp(); v_g medicuria_identity.break_glass_grants;
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 SELECT * INTO v_old FROM medicuria_identity.break_glass_uses WHERE use_id=p_use;
 IF FOUND THEN
  IF v_old.cell_id=p_cell AND v_old.facility_id=p_fac AND v_old.actor_id=p_actor AND v_old.grant_id IS NOT DISTINCT FROM p_grant
   AND v_old.permission=p_perm AND v_old.resource_ref IS NOT DISTINCT FROM p_resource_ref THEN RETURN v_old.outcome='ALLOWED'; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
 END IF;
 SELECT * INTO v_g FROM medicuria_identity.break_glass_grants
  WHERE grant_id=p_grant AND cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor;
 v_ok:=FOUND AND v_g.revoked_at IS NULL AND p_perm=ANY(v_g.permissions) AND v_now>=v_g.granted_at AND v_now<v_g.expires_at
  AND (v_g.resource_ref IS NULL OR v_g.resource_ref IS NOT DISTINCT FROM p_resource_ref);
 INSERT INTO medicuria_identity.break_glass_uses(use_id,cell_id,facility_id,actor_id,grant_id,permission,resource_ref,outcome,correlation,used_at)
  VALUES(p_use,p_cell,p_fac,p_actor,p_grant,p_perm,p_resource_ref,
   CASE WHEN v_ok THEN 'ALLOWED' ELSE 'DENIED' END,p_correlation,v_now);
 PERFORM medicuria_identity.bg_append_audit(p_cell,CASE WHEN v_ok THEN 'BG_USED' ELSE 'BG_USE_DENIED' END,p_grant,p_fac,p_actor,p_actor);
 RETURN v_ok;
END $$;

-- Early termination (fail-safe direction): the named actor or a reviewer. Idempotent.
CREATE OR REPLACE FUNCTION medicuria_identity.revoke_break_glass(p_grant uuid,p_cell uuid,p_fac uuid,p_by uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE g medicuria_identity.break_glass_grants;
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 SELECT * INTO g FROM medicuria_identity.break_glass_grants WHERE grant_id=p_grant AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GRANT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF p_by<>g.actor_id THEN PERFORM medicuria_identity.bg_assert_authority(p_cell,p_fac,p_by,'REVIEW'); END IF;
 IF g.revoked_at IS NOT NULL THEN RETURN; END IF;
 UPDATE medicuria_identity.break_glass_grants SET revoked_at=clock_timestamp(),revoked_by=p_by WHERE grant_id=p_grant;
 PERFORM medicuria_identity.bg_append_audit(p_cell,'BG_REVOKED',p_grant,p_fac,g.actor_id,p_by);
END $$;

-- Retrospective review by a DIFFERENT actor, only once the grant has ended (expired or revoked).
-- PENDING -> ACCEPTED | ESCALATED; final. Identical replay returns; anything else is an invalid transition.
CREATE OR REPLACE FUNCTION medicuria_identity.review_break_glass(p_grant uuid,p_cell uuid,p_fac uuid,p_reviewer uuid,
 p_decision text,p_note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE g medicuria_identity.break_glass_grants; v_now timestamptz:=clock_timestamp();
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 IF p_decision NOT IN('ACCEPTED','ESCALATED') THEN RAISE EXCEPTION 'INVALID_DECISION' USING ERRCODE='23514'; END IF;
 PERFORM medicuria_identity.bg_assert_authority(p_cell,p_fac,p_reviewer,'REVIEW');
 SELECT * INTO g FROM medicuria_identity.break_glass_grants WHERE grant_id=p_grant AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GRANT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF p_reviewer=g.actor_id THEN RAISE EXCEPTION 'SELF_REVIEW_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF g.review_status<>'PENDING' THEN
  IF g.review_status=p_decision AND g.reviewed_by=p_reviewer THEN RETURN g.review_status; END IF;
  RAISE EXCEPTION 'INVALID_TRANSITION:%->%',g.review_status,p_decision USING ERRCODE='55000';
 END IF;
 IF g.revoked_at IS NULL AND v_now<g.expires_at THEN RAISE EXCEPTION 'GRANT_STILL_ACTIVE' USING ERRCODE='55000'; END IF;
 IF p_decision='ESCALATED' AND (p_note IS NULL OR btrim(p_note)='') THEN
  RAISE EXCEPTION 'ESCALATION_NOTE_REQUIRED' USING ERRCODE='23514'; END IF;
 UPDATE medicuria_identity.break_glass_grants SET review_status=p_decision,reviewed_by=p_reviewer,reviewed_at=v_now,review_note=p_note
  WHERE grant_id=p_grant;
 PERFORM medicuria_identity.bg_append_audit(p_cell,CASE WHEN p_decision='ACCEPTED' THEN 'BG_REVIEW_ACCEPTED' ELSE 'BG_REVIEW_ESCALATED' END,
  p_grant,p_fac,g.actor_id,p_reviewer);
 RETURN p_decision;
END $$;

-- Review queue. Deadline = end of the first STAFFED review shift that starts after the grant was
-- made (the "next staffed shift"). No staffed shift configured => deadline NULL and, once the grant
-- has ended, it is flagged (fail closed: unreviewable without a configured shift). No threshold invented.
CREATE OR REPLACE VIEW medicuria_identity.break_glass_review_queue WITH (security_invoker=true) AS
 SELECT g.cell_id,g.facility_id,g.grant_id,g.actor_id,g.permissions,g.resource_ref,g.reason,g.granted_at,g.expires_at,
  g.revoked_at,g.review_status,g.reviewed_by,g.reviewed_at,g.review_note,s.shift_until AS review_deadline,
  (g.review_status='PENDING' AND (g.revoked_at IS NOT NULL OR g.expires_at<=clock_timestamp())
    AND (s.shift_until IS NULL OR s.shift_until<=clock_timestamp())) AS overdue,
  (s.shift_until IS NULL) AS no_review_shift_configured,
  (g.revoked_at IS NULL AND g.expires_at>clock_timestamp()) AS currently_active
 FROM medicuria_identity.break_glass_grants g
 LEFT JOIN LATERAL (SELECT x.shift_until FROM medicuria_identity.bg_review_shifts x
   WHERE x.cell_id=g.cell_id AND x.facility_id=g.facility_id AND x.staffed AND x.shift_from>g.granted_at
   ORDER BY x.shift_from LIMIT 1) s ON true;
CREATE OR REPLACE VIEW medicuria_identity.break_glass_review_overdue WITH (security_invoker=true) AS
 SELECT * FROM medicuria_identity.break_glass_review_queue WHERE overdue;

DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['bg_authorities','bg_eligible_permissions','bg_review_shifts','break_glass_grants','break_glass_uses','break_glass_audit']
 LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('GRANT SELECT ON medicuria_identity.%I TO medicuria_identity_break_glass_runtime',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_bg_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_bg_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_break_glass_runtime;
GRANT SELECT ON medicuria_identity.break_glass_review_queue,medicuria_identity.break_glass_review_overdue TO medicuria_identity_break_glass_runtime;

ALTER FUNCTION medicuria_identity.request_break_glass(uuid,uuid,uuid,uuid,text[],text,text) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
ALTER FUNCTION medicuria_identity.record_break_glass_use(uuid,uuid,uuid,uuid,uuid,text,text,text) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
ALTER FUNCTION medicuria_identity.revoke_break_glass(uuid,uuid,uuid,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
ALTER FUNCTION medicuria_identity.review_break_glass(uuid,uuid,uuid,uuid,text,text) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
ALTER FUNCTION medicuria_identity.bg_append_audit(uuid,text,uuid,uuid,uuid,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
REVOKE ALL ON FUNCTION medicuria_identity.bg_append_audit(uuid,text,uuid,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.request_break_glass(uuid,uuid,uuid,uuid,text[],text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.record_break_glass_use(uuid,uuid,uuid,uuid,uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.revoke_break_glass(uuid,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.review_break_glass(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.break_glass_effective(uuid,uuid,uuid,text,timestamptz,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.request_break_glass(uuid,uuid,uuid,uuid,text[],text,text) TO medicuria_identity_break_glass_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.record_break_glass_use(uuid,uuid,uuid,uuid,uuid,text,text,text) TO medicuria_identity_break_glass_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.revoke_break_glass(uuid,uuid,uuid,uuid) TO medicuria_identity_break_glass_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.review_break_glass(uuid,uuid,uuid,uuid,text,text) TO medicuria_identity_break_glass_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.break_glass_effective(uuid,uuid,uuid,text,timestamptz,text) TO medicuria_identity_break_glass_runtime;
COMMIT;
