-- MEDICURIA M33 additive: two-person commissioning of the authority tables that no screen writes.
-- Apply after workforce_grant_admin_v1.sql (and, for their kinds, m33_screens_v1.sql and break_glass_v1.sql), as the same
-- non-superuser owner of those tables. The steps are in deploy/production/M33_AUTHORITY_COMMISSIONING.md.
-- The DBA pre-creates the NOLOGIN role medicuria_identity_commissioner and one personal LOGIN per named operator that may SET it.
-- One operator proposes, a different login and a different named person confirms within 24 hours, and only then is the row written.
-- Both steps are kept in an append-only hash chain. Nothing is seeded, and no staff permission is granted here.
-- Separation of duty (NIST RBAC, INCITS 359): one person can never hold both sides of the same maker-checker pair.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.assert_scope(uuid,uuid)') IS NULL THEN
  RAISE EXCEPTION 'apply workforce_grant_admin_v1.sql first'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_commissioner'
   AND NOT (rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN
  RAISE EXCEPTION 'role medicuria_identity_commissioner must pre-exist as restricted NOLOGIN NOINHERIT (DBA step)'; END IF;
END $g$;

CREATE TABLE IF NOT EXISTS medicuria_identity.authority_commissionings(
 commissioning_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN('GRANT_ADMIN','SCREENS_ADMIN','BREAK_GLASS_AUTHORITY','BREAK_GLASS_PERMISSION',
  'BREAK_GLASS_REVIEW_SHIFT','PERMISSION','ROLE_CODE','PROCEDURE_CODE')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 proposed_login name NOT NULL, proposed_person varchar(120) NOT NULL CHECK(length(btrim(proposed_person))>=3),
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','CONFIRMED','REJECTED')),
 decided_login name, decided_person varchar(120), decided_at timestamptz,
 CHECK((status='PENDING')=(decided_login IS NULL AND decided_person IS NULL AND decided_at IS NULL)),
 CHECK(status<>'CONFIRMED' OR (decided_login<>proposed_login AND lower(btrim(decided_person))<>lower(btrim(proposed_person)))));
CREATE TABLE IF NOT EXISTS medicuria_identity.authority_commissioning_audit(
 cell_id uuid NOT NULL, seq bigint NOT NULL CHECK(seq>=1), commissioning_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(10) NOT NULL CHECK(kind IN('PROPOSED','CONFIRMED','REJECTED')), payload_sha256 char(64) NOT NULL,
 db_login name NOT NULL, person varchar(120) NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 prev_hash char(64) NOT NULL, entry_hash char(64) NOT NULL CHECK(entry_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(cell_id,seq));
DROP TRIGGER IF EXISTS commissioning_audit_no_change ON medicuria_identity.authority_commissioning_audit;
CREATE TRIGGER commissioning_audit_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_identity.authority_commissioning_audit
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.admin_audit_immutable();
DROP TRIGGER IF EXISTS commissionings_no_delete ON medicuria_identity.authority_commissionings;
CREATE TRIGGER commissionings_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.authority_commissionings
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.no_delete();
CREATE OR REPLACE FUNCTION medicuria_identity.commissioning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status<>'PENDING' OR to_jsonb(NEW)-ARRAY['status','decided_login','decided_person','decided_at']
   IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','decided_login','decided_person','decided_at'] THEN
  RAISE EXCEPTION 'COMMISSIONING_FINAL' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS commissioning_guard ON medicuria_identity.authority_commissionings;
CREATE TRIGGER commissioning_guard BEFORE UPDATE ON medicuria_identity.authority_commissionings
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.commissioning_guard();

CREATE OR REPLACE FUNCTION medicuria_identity.commissioning_audit(c medicuria_identity.authority_commissionings,p_kind text,p_person text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_seq bigint; v_prev char(64); v_now timestamptz:=clock_timestamp(); v_sum text:=encode(sha256(convert_to(c.payload::text,'UTF8')),'hex');
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('m33commissioning:'||c.cell_id::text,0));
 SELECT seq,entry_hash INTO v_seq,v_prev FROM medicuria_identity.authority_commissioning_audit
  WHERE cell_id=c.cell_id ORDER BY seq DESC LIMIT 1;
 v_seq:=COALESCE(v_seq,0)+1; v_prev:=COALESCE(v_prev,repeat('0',64));
 INSERT INTO medicuria_identity.authority_commissioning_audit VALUES(c.cell_id,v_seq,c.commissioning_id,c.facility_id,p_kind,v_sum,
  session_user,p_person,v_now,v_prev,encode(sha256(convert_to(concat_ws('|',v_prev,c.cell_id,v_seq,c.commissioning_id,c.facility_id,
   p_kind,v_sum,session_user,p_person,extract(epoch FROM v_now)::text),'UTF8')),'hex'));
END $$;

-- Exactly the expected keys, and a duty pair is never given to one person. Runs at the proposal and again at the confirmation.
CREATE OR REPLACE FUNCTION medicuria_identity.commissioning_validate(p_kind text,p jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_keys text[]; v_flag text; v_until timestamptz;
BEGIN
 v_keys:=CASE p_kind
  WHEN 'GRANT_ADMIN' THEN ARRAY['active','approve','person','request','revoke','validUntil']
  WHEN 'SCREENS_ADMIN' THEN ARRAY['active','approvePrivilege','onboard','person','requestPrivilege','revokeSession','validUntil','verify']
  WHEN 'BREAK_GLASS_AUTHORITY' THEN ARRAY['active','person','request','review','validUntil']
  WHEN 'BREAK_GLASS_REVIEW_SHIFT' THEN ARRAY['from','shift','until']
  WHEN 'ROLE_CODE' THEN ARRAY['code'] WHEN 'PROCEDURE_CODE' THEN ARRAY['code']
  WHEN 'PERMISSION' THEN ARRAY['active','code'] WHEN 'BREAK_GLASS_PERMISSION' THEN ARRAY['active','code'] END;
 IF v_keys IS NULL OR (SELECT array_agg(k ORDER BY k COLLATE "C") FROM jsonb_object_keys(p) k) IS DISTINCT FROM v_keys THEN
  RAISE EXCEPTION 'INVALID_PAYLOAD_KEYS' USING ERRCODE='23514'; END IF;
 FOREACH v_flag IN ARRAY v_keys LOOP
  IF jsonb_typeof(p->v_flag)<>(CASE WHEN v_flag IN('person','validUntil','shift','from','until','code') THEN 'string' ELSE 'boolean' END) THEN
   RAISE EXCEPTION 'INVALID_PAYLOAD_VALUE:%',v_flag USING ERRCODE='23514'; END IF;
 END LOOP;
 IF p ? 'person' THEN
  PERFORM (p->>'person')::uuid;
  v_until:=(p->>'validUntil')::timestamptz;
  IF (p->>'active')::boolean AND (v_until<=clock_timestamp() OR v_until>clock_timestamp()+interval '400 days') THEN
   RAISE EXCEPTION 'INVALID_VALIDITY' USING ERRCODE='23514'; END IF;
 END IF;
 IF (p_kind='GRANT_ADMIN' AND (p->>'request')::boolean AND (p->>'approve')::boolean)
  OR (p_kind='SCREENS_ADMIN' AND (((p->>'onboard')::boolean AND (p->>'verify')::boolean)
    OR ((p->>'requestPrivilege')::boolean AND (p->>'approvePrivilege')::boolean)))
  OR (p_kind='BREAK_GLASS_AUTHORITY' AND (p->>'request')::boolean AND (p->>'review')::boolean) THEN
  RAISE EXCEPTION 'SEPARATION_OF_DUTY' USING ERRCODE='42501'; END IF;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.propose_authority(p_id uuid,p_cell uuid,p_fac uuid,p_kind text,p_payload jsonb,p_reason text,p_person text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE c medicuria_identity.authority_commissionings;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 SELECT * INTO c FROM medicuria_identity.authority_commissionings WHERE commissioning_id=p_id;
 IF FOUND THEN
  IF (c.cell_id,c.facility_id,c.kind,c.payload,c.reason,c.proposed_login,c.proposed_person)
   IS NOT DISTINCT FROM (p_cell,p_fac,p_kind::varchar,p_payload,p_reason::varchar,session_user::name,p_person::varchar) THEN RETURN p_id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
 END IF;
 PERFORM medicuria_identity.commissioning_validate(p_kind,p_payload);
 INSERT INTO medicuria_identity.authority_commissionings(commissioning_id,cell_id,facility_id,kind,payload,reason,proposed_login,proposed_person)
  VALUES(p_id,p_cell,p_fac,p_kind,p_payload,p_reason,session_user,p_person) RETURNING * INTO c;
 PERFORM medicuria_identity.commissioning_audit(c,'PROPOSED',p_person);
 RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.decide_authority(p_id uuid,p_cell uuid,p_fac uuid,p_confirm boolean,p_person text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE c medicuria_identity.authority_commissionings; p jsonb; v_new text:=CASE WHEN p_confirm THEN 'CONFIRMED' ELSE 'REJECTED' END;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 IF p_confirm IS NULL OR p_person IS NULL OR length(btrim(p_person))<3 THEN RAISE EXCEPTION 'INVALID_DECISION' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM medicuria_identity.authority_commissionings WHERE commissioning_id=p_id AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMISSIONING_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF c.status<>'PENDING' THEN
  IF c.status=v_new AND c.decided_login=session_user THEN RETURN c.status; END IF;
  RAISE EXCEPTION 'COMMISSIONING_FINAL' USING ERRCODE='55000';
 END IF;
 IF p_confirm THEN
  IF c.proposed_login=session_user OR lower(btrim(c.proposed_person))=lower(btrim(p_person)) THEN
   RAISE EXCEPTION 'SECOND_PERSON_REQUIRED' USING ERRCODE='42501'; END IF;
  IF c.proposed_at<clock_timestamp()-interval '24 hours' THEN RAISE EXCEPTION 'PROPOSAL_EXPIRED' USING ERRCODE='55000'; END IF;
  p:=c.payload;
  PERFORM medicuria_identity.commissioning_validate(c.kind,p);
  CASE c.kind
  WHEN 'GRANT_ADMIN' THEN
   INSERT INTO medicuria_identity.admin_authorities(cell_id,facility_id,admin_id,can_request,can_approve,can_revoke,active,valid_until)
    VALUES(p_cell,p_fac,(p->>'person')::uuid,(p->>'request')::boolean,(p->>'approve')::boolean,(p->>'revoke')::boolean,(p->>'active')::boolean,(p->>'validUntil')::timestamptz)
    ON CONFLICT(cell_id,facility_id,admin_id) DO UPDATE SET can_request=EXCLUDED.can_request,can_approve=EXCLUDED.can_approve,
     can_revoke=EXCLUDED.can_revoke,active=EXCLUDED.active,valid_until=EXCLUDED.valid_until;
  WHEN 'SCREENS_ADMIN' THEN
   INSERT INTO medicuria_identity.m33_authorities(cell_id,facility_id,admin_id,can_onboard,can_verify,can_request_privilege,can_approve_privilege,can_revoke_session,active,valid_until)
    VALUES(p_cell,p_fac,(p->>'person')::uuid,(p->>'onboard')::boolean,(p->>'verify')::boolean,(p->>'requestPrivilege')::boolean,
     (p->>'approvePrivilege')::boolean,(p->>'revokeSession')::boolean,(p->>'active')::boolean,(p->>'validUntil')::timestamptz)
    ON CONFLICT(cell_id,facility_id,admin_id) DO UPDATE SET can_onboard=EXCLUDED.can_onboard,can_verify=EXCLUDED.can_verify,
     can_request_privilege=EXCLUDED.can_request_privilege,can_approve_privilege=EXCLUDED.can_approve_privilege,
     can_revoke_session=EXCLUDED.can_revoke_session,active=EXCLUDED.active,valid_until=EXCLUDED.valid_until;
  WHEN 'BREAK_GLASS_AUTHORITY' THEN
   INSERT INTO medicuria_identity.bg_authorities(cell_id,facility_id,actor_id,can_request,can_review,active,valid_until)
    VALUES(p_cell,p_fac,(p->>'person')::uuid,(p->>'request')::boolean,(p->>'review')::boolean,(p->>'active')::boolean,(p->>'validUntil')::timestamptz)
    ON CONFLICT(cell_id,facility_id,actor_id) DO UPDATE SET can_request=EXCLUDED.can_request,can_review=EXCLUDED.can_review,
     active=EXCLUDED.active,valid_until=EXCLUDED.valid_until;
  WHEN 'BREAK_GLASS_PERMISSION' THEN
   INSERT INTO medicuria_identity.bg_eligible_permissions(cell_id,permission,active) VALUES(p_cell,p->>'code',(p->>'active')::boolean)
    ON CONFLICT(cell_id,permission) DO UPDATE SET active=EXCLUDED.active;
  WHEN 'BREAK_GLASS_REVIEW_SHIFT' THEN
   INSERT INTO medicuria_identity.bg_review_shifts(cell_id,facility_id,shift_id,shift_from,shift_until)
    VALUES(p_cell,p_fac,(p->>'shift')::uuid,(p->>'from')::timestamptz,(p->>'until')::timestamptz);
  WHEN 'PERMISSION' THEN
   INSERT INTO medicuria_identity.permission_catalog(cell_id,permission,active) VALUES(p_cell,p->>'code',(p->>'active')::boolean)
    ON CONFLICT(cell_id,permission) DO UPDATE SET active=EXCLUDED.active;
  WHEN 'ROLE_CODE' THEN
   INSERT INTO medicuria_identity.m33_role_catalog(cell_id,role_code) VALUES(p_cell,p->>'code') ON CONFLICT DO NOTHING;
  WHEN 'PROCEDURE_CODE' THEN
   INSERT INTO medicuria_identity.m33_procedure_catalog(cell_id,procedure_code) VALUES(p_cell,p->>'code') ON CONFLICT DO NOTHING;
  END CASE;
 END IF;
 UPDATE medicuria_identity.authority_commissionings SET status=v_new,decided_login=session_user,decided_person=p_person,decided_at=clock_timestamp()
  WHERE commissioning_id=p_id;
 PERFORM medicuria_identity.commissioning_audit(c,v_new,p_person);
 RETURN v_new;
END $$;

DO $p$
DECLARE tab text; f regprocedure;
BEGIN
 FOREACH tab IN ARRAY ARRAY['authority_commissionings','authority_commissioning_audit'] LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('GRANT SELECT ON medicuria_identity.%I TO medicuria_identity_commissioner',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='medicuria_identity'::regnamespace
   AND proname IN('commissioning_guard','commissioning_audit','commissioning_validate','propose_authority','decide_authority') LOOP
  EXECUTE format('ALTER FUNCTION %s SET search_path=pg_catalog,medicuria_identity',f);
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f);
 END LOOP;
END $p$;
ALTER FUNCTION medicuria_identity.propose_authority(uuid,uuid,uuid,text,jsonb,text,text) SECURITY DEFINER;
ALTER FUNCTION medicuria_identity.decide_authority(uuid,uuid,uuid,boolean,text) SECURITY DEFINER;
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_commissioner;
GRANT EXECUTE ON FUNCTION medicuria_identity.propose_authority(uuid,uuid,uuid,text,jsonb,text,text),
 medicuria_identity.decide_authority(uuid,uuid,uuid,boolean,text) TO medicuria_identity_commissioner;
COMMIT;
