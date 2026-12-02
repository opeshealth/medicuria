-- MEDICURIA M33 screens support -- workforce accounts (S01/S02), clinical privilege review (S04),
-- session registry + revocation (S06). ADDITIVE; does not touch earlier M33 scripts.
-- Nothing is seeded: no authorities, no role catalog, no procedure catalog, no sessions. Role codes and
-- procedure codes are hospital configuration; with an empty catalog every submit fails closed.
-- Identity-evidence / contact / employment values are OPAQUE references (no PII, no documents stored).
-- Acting ids are parameters supplied by the verified P03 session; this script has no authentication.
-- Maker-checker: verifier/approver must differ from the submitter AND from the subject.
-- Apply as a non-superuser owner; the DBA pre-creates NOLOGIN medicuria_identity_m33_screens_runtime.
BEGIN;
DO $roles$
BEGIN
 IF to_regnamespace('medicuria_identity') IS NULL THEN
  RAISE EXCEPTION 'schema medicuria_identity must exist (created by the P03 identity scripts)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_m33_screens_runtime'
   AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper) THEN
  RAISE EXCEPTION 'role medicuria_identity_m33_screens_runtime must pre-exist as restricted NOLOGIN (DBA step)'; END IF;
END $roles$;

CREATE TABLE IF NOT EXISTS medicuria_identity.m33_authorities(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, admin_id uuid NOT NULL,
 can_onboard boolean NOT NULL DEFAULT false, can_verify boolean NOT NULL DEFAULT false,
 can_request_privilege boolean NOT NULL DEFAULT false, can_approve_privilege boolean NOT NULL DEFAULT false,
 can_revoke_session boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT false, valid_until timestamptz NOT NULL,
 PRIMARY KEY(cell_id,facility_id,admin_id));
CREATE TABLE IF NOT EXISTS medicuria_identity.m33_role_catalog(
 cell_id uuid NOT NULL, role_code varchar(64) NOT NULL CHECK(role_code ~ '^[a-z][a-z0-9_.:-]{1,63}$'),
 PRIMARY KEY(cell_id,role_code));
CREATE TABLE IF NOT EXISTS medicuria_identity.m33_procedure_catalog(
 cell_id uuid NOT NULL, procedure_code varchar(64) NOT NULL CHECK(procedure_code ~ '^[a-z][a-z0-9_.:-]{1,63}$'),
 PRIMARY KEY(cell_id,procedure_code));

CREATE TABLE IF NOT EXISTS medicuria_identity.workforce_accounts(
 account_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 organization varchar(120) NOT NULL CHECK(btrim(organization)<>''),
 evidence_ref varchar(160) NOT NULL CHECK(btrim(evidence_ref)<>''),
 contact_ref varchar(160) NOT NULL CHECK(btrim(contact_ref)<>''),
 employment_ref varchar(160) NOT NULL CHECK(btrim(employment_ref)<>''),
 roles text[] NOT NULL DEFAULT '{}',
 status varchar(24) NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK(status IN('PENDING_VERIFICATION','ACTIVE','REJECTED')),
 expires_at timestamptz NOT NULL,
 submitted_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, verified_at timestamptz,
 UNIQUE(cell_id,facility_id,subject_id),
 CHECK(submitted_by<>subject_id),
 CHECK((status='PENDING_VERIFICATION')=(verified_by IS NULL AND verified_at IS NULL)),
 CHECK(verified_by IS NULL OR (verified_by<>submitted_by AND verified_by<>subject_id)));
CREATE TABLE IF NOT EXISTS medicuria_identity.clinical_privileges(
 privilege_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 subject_id uuid NOT NULL, procedure_code varchar(64) NOT NULL,
 credential_ref varchar(160) NOT NULL CHECK(btrim(credential_ref)<>''),
 evidence_ref varchar(160) NOT NULL CHECK(btrim(evidence_ref)<>''),
 valid_from timestamptz NOT NULL, valid_until timestamptz NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','APPROVED','REJECTED')),
 requested_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(1000),
 CHECK(valid_until>valid_from), CHECK(requested_by<>subject_id),
 CHECK((status='PENDING')=(decided_by IS NULL AND decided_at IS NULL)),
 CHECK(decided_by IS NULL OR (decided_by<>requested_by AND decided_by<>subject_id)),
 CHECK(status<>'REJECTED' OR (decision_note IS NOT NULL AND btrim(decision_note)<>'')));
-- Session registry: non-secret metadata only (no tokens, no token digests). Populated by the P03
-- session issuer (owner process); the screens runtime gets SELECT + revoke-by-function only.
CREATE TABLE IF NOT EXISTS medicuria_identity.staff_session_registry(
 session_ref uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 authenticator varchar(48), created_at timestamptz NOT NULL, last_activity_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz, revoked_by uuid, revoke_reason varchar(500),
 CHECK((revoked_at IS NULL)=(revoked_by IS NULL) AND (revoked_at IS NULL)=(revoke_reason IS NULL)));
CREATE TABLE IF NOT EXISTS medicuria_identity.m33_screens_audit(
 cell_id uuid NOT NULL, seq bigint NOT NULL CHECK(seq>=1),
 kind varchar(32) NOT NULL CHECK(kind IN('ACCOUNT_SUBMITTED','ACCOUNT_VERIFIED','ACCOUNT_REJECTED',
  'PRIVILEGE_REQUESTED','PRIVILEGE_APPROVED','PRIVILEGE_REJECTED','SESSION_REVOKED')),
 facility_id uuid NOT NULL, subject_ref uuid NOT NULL, actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 prev_hash char(64) NOT NULL, entry_hash char(64) NOT NULL CHECK(entry_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(cell_id,seq));

CREATE OR REPLACE FUNCTION medicuria_identity.m33s_immutable() RETURNS trigger LANGUAGE plpgsql
AS $$ BEGIN RAISE EXCEPTION 'm33_screens_audit is append-only'; END $$;
DROP TRIGGER IF EXISTS m33s_audit_no_change ON medicuria_identity.m33_screens_audit;
CREATE TRIGGER m33s_audit_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_identity.m33_screens_audit
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.m33s_immutable();
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_no_delete() RETURNS trigger LANGUAGE plpgsql
AS $$ BEGIN RAISE EXCEPTION 'deletion forbidden'; END $$;
DO $t$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['workforce_accounts','clinical_privileges','staff_session_registry'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS m33s_no_delete ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE TRIGGER m33s_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.m33s_no_delete()',tab);
 END LOOP; END $t$;
-- Decisions are final; identity fields never change.
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_account_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.account_id,NEW.cell_id,NEW.facility_id,NEW.subject_id,NEW.organization,NEW.evidence_ref,NEW.contact_ref,
  NEW.employment_ref,NEW.roles,NEW.expires_at,NEW.submitted_by)
  IS DISTINCT FROM (OLD.account_id,OLD.cell_id,OLD.facility_id,OLD.subject_id,OLD.organization,OLD.evidence_ref,
  OLD.contact_ref,OLD.employment_ref,OLD.roles,OLD.expires_at,OLD.submitted_by) THEN
  RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.status<>'PENDING_VERIFICATION' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS m33s_account_guard ON medicuria_identity.workforce_accounts;
CREATE TRIGGER m33s_account_guard BEFORE UPDATE ON medicuria_identity.workforce_accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33s_account_guard();
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_privilege_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.privilege_id,NEW.cell_id,NEW.facility_id,NEW.subject_id,NEW.procedure_code,NEW.credential_ref,NEW.evidence_ref,
  NEW.valid_from,NEW.valid_until,NEW.requested_by)
  IS DISTINCT FROM (OLD.privilege_id,OLD.cell_id,OLD.facility_id,OLD.subject_id,OLD.procedure_code,OLD.credential_ref,
  OLD.evidence_ref,OLD.valid_from,OLD.valid_until,OLD.requested_by) THEN
  RAISE EXCEPTION 'PRIVILEGE_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.status<>'PENDING' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS m33s_privilege_guard ON medicuria_identity.clinical_privileges;
CREATE TRIGGER m33s_privilege_guard BEFORE UPDATE ON medicuria_identity.clinical_privileges
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33s_privilege_guard();
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_session_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.session_ref,NEW.cell_id,NEW.facility_id,NEW.actor_id,NEW.created_at,NEW.expires_at)
  IS DISTINCT FROM (OLD.session_ref,OLD.cell_id,OLD.facility_id,OLD.actor_id,OLD.created_at,OLD.expires_at) THEN
  RAISE EXCEPTION 'SESSION_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.revoked_at IS NOT NULL AND (NEW.revoked_at,NEW.revoked_by,NEW.revoke_reason)
  IS DISTINCT FROM (OLD.revoked_at,OLD.revoked_by,OLD.revoke_reason) THEN
  RAISE EXCEPTION 'REVOCATION_FINAL' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS m33s_session_guard ON medicuria_identity.staff_session_registry;
CREATE TRIGGER m33s_session_guard BEFORE UPDATE ON medicuria_identity.staff_session_registry
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33s_session_guard();

CREATE OR REPLACE FUNCTION medicuria_identity.m33s_scope(p_cell uuid,p_fac uuid) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid
  OR p_fac IS DISTINCT FROM NULLIF(current_setting('medicuria.facility',true),'')::uuid THEN
  RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_authority(p_cell uuid,p_fac uuid,p_who uuid,p_cap text) RETURNS void
LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who AND a.active AND a.valid_until>clock_timestamp()
   AND CASE p_cap WHEN 'ONBOARD' THEN a.can_onboard WHEN 'VERIFY' THEN a.can_verify
    WHEN 'PRIV_REQUEST' THEN a.can_request_privilege WHEN 'PRIV_APPROVE' THEN a.can_approve_privilege
    WHEN 'SESSION_REVOKE' THEN a.can_revoke_session ELSE false END) THEN
  RAISE EXCEPTION 'AUTHORITY_DENIED:%',p_cap USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_audit(p_cell uuid,p_kind text,p_fac uuid,p_subject uuid,p_actor uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_seq bigint; v_prev char(64); v_now timestamptz:=clock_timestamp();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('m33screensaudit:'||p_cell::text,0));
 SELECT seq,entry_hash INTO v_seq,v_prev FROM medicuria_identity.m33_screens_audit WHERE cell_id=p_cell ORDER BY seq DESC LIMIT 1;
 v_seq:=COALESCE(v_seq,0)+1; v_prev:=COALESCE(v_prev,repeat('0',64));
 INSERT INTO medicuria_identity.m33_screens_audit VALUES(p_cell,v_seq,p_kind,p_fac,p_subject,p_actor,v_now,v_prev,
  encode(sha256(convert_to(concat_ws('|',v_prev,p_cell,v_seq,p_kind,p_fac,p_subject,p_actor,extract(epoch FROM v_now)::text),'UTF8')),'hex'));
END $$;

-- S02 maker step. Idempotent on p_account.
CREATE OR REPLACE FUNCTION medicuria_identity.submit_workforce_account(p_account uuid,p_cell uuid,p_fac uuid,p_subject uuid,
 p_org text,p_evidence text,p_contact text,p_employment text,p_roles text[],p_expires timestamptz,p_by uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.workforce_accounts;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'ONBOARD');
 SELECT * INTO o FROM medicuria_identity.workforce_accounts WHERE account_id=p_account;
 IF FOUND THEN
  IF (o.cell_id,o.facility_id,o.subject_id,o.organization,o.evidence_ref,o.contact_ref,o.employment_ref,o.roles,o.expires_at,o.submitted_by)
   IS NOT DISTINCT FROM (p_cell,p_fac,p_subject,p_org,p_evidence,p_contact,p_employment,COALESCE(p_roles,'{}'),p_expires,p_by)
  THEN RETURN p_account; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
 IF p_by=p_subject THEN RAISE EXCEPTION 'SELF_ONBOARD_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_expires<=clock_timestamp() THEN RAISE EXCEPTION 'EXPIRY_IN_PAST' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(COALESCE(p_roles,'{}')) r WHERE r IS NULL OR NOT EXISTS(
   SELECT 1 FROM medicuria_identity.m33_role_catalog c WHERE c.cell_id=p_cell AND c.role_code=r)) THEN
  RAISE EXCEPTION 'UNKNOWN_ROLE' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_identity.workforce_accounts(account_id,cell_id,facility_id,subject_id,organization,evidence_ref,contact_ref,
  employment_ref,roles,expires_at,submitted_by) VALUES(p_account,p_cell,p_fac,p_subject,p_org,p_evidence,p_contact,p_employment,
  COALESCE(p_roles,'{}'),p_expires,p_by);
 PERFORM medicuria_identity.m33s_audit(p_cell,'ACCOUNT_SUBMITTED',p_fac,p_account,p_by);
 RETURN p_account;
END $$;
-- S02 checker step: independent verifier. PENDING_VERIFICATION -> ACTIVE | REJECTED, final.
CREATE OR REPLACE FUNCTION medicuria_identity.verify_workforce_account(p_account uuid,p_cell uuid,p_fac uuid,p_verifier uuid,p_approve boolean)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE a medicuria_identity.workforce_accounts; v_new text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_verifier,'VERIFY');
 SELECT * INTO a FROM medicuria_identity.workforce_accounts WHERE account_id=p_account AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 v_new:=CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REJECTED' END;
 IF a.status<>'PENDING_VERIFICATION' THEN
  IF a.status=v_new AND a.verified_by=p_verifier THEN RETURN a.status; END IF;
  RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 IF p_verifier=a.submitted_by OR p_verifier=a.subject_id THEN RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF a.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'ACCOUNT_EXPIRED' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.workforce_accounts SET status=v_new,verified_by=p_verifier,verified_at=clock_timestamp() WHERE account_id=p_account;
 PERFORM medicuria_identity.m33s_audit(p_cell,CASE WHEN p_approve THEN 'ACCOUNT_VERIFIED' ELSE 'ACCOUNT_REJECTED' END,p_fac,p_account,p_verifier);
 RETURN v_new;
END $$;
-- S04
CREATE OR REPLACE FUNCTION medicuria_identity.request_clinical_privilege(p_priv uuid,p_cell uuid,p_fac uuid,p_subject uuid,
 p_procedure text,p_credential text,p_evidence text,p_from timestamptz,p_until timestamptz,p_by uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.clinical_privileges;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'PRIV_REQUEST');
 SELECT * INTO o FROM medicuria_identity.clinical_privileges WHERE privilege_id=p_priv;
 IF FOUND THEN
  IF (o.cell_id,o.facility_id,o.subject_id,o.procedure_code,o.credential_ref,o.evidence_ref,o.valid_from,o.valid_until,o.requested_by)
   IS NOT DISTINCT FROM (p_cell,p_fac,p_subject,p_procedure,p_credential,p_evidence,p_from,p_until,p_by) THEN RETURN p_priv; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.m33_procedure_catalog c WHERE c.cell_id=p_cell AND c.procedure_code=p_procedure) THEN
  RAISE EXCEPTION 'UNKNOWN_PROCEDURE' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts a WHERE a.cell_id=p_cell AND a.facility_id=p_fac
   AND a.subject_id=p_subject AND a.status='ACTIVE' AND a.expires_at>clock_timestamp()) THEN
  RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE' USING ERRCODE='55000'; END IF;
 INSERT INTO medicuria_identity.clinical_privileges(privilege_id,cell_id,facility_id,subject_id,procedure_code,credential_ref,
  evidence_ref,valid_from,valid_until,requested_by) VALUES(p_priv,p_cell,p_fac,p_subject,p_procedure,p_credential,p_evidence,p_from,p_until,p_by);
 PERFORM medicuria_identity.m33s_audit(p_cell,'PRIVILEGE_REQUESTED',p_fac,p_priv,p_by);
 RETURN p_priv;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.decide_clinical_privilege(p_priv uuid,p_cell uuid,p_fac uuid,p_approver uuid,
 p_approve boolean,p_note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE c medicuria_identity.clinical_privileges; v_new text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_approver,'PRIV_APPROVE');
 SELECT * INTO c FROM medicuria_identity.clinical_privileges WHERE privilege_id=p_priv AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRIVILEGE_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 v_new:=CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END;
 IF c.status<>'PENDING' THEN
  IF c.status=v_new AND c.decided_by=p_approver THEN RETURN c.status; END IF;
  RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 IF p_approver=c.requested_by OR p_approver=c.subject_id THEN RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF NOT p_approve AND (p_note IS NULL OR btrim(p_note)='') THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='23514'; END IF;
 IF c.valid_until<=clock_timestamp() THEN RAISE EXCEPTION 'REQUEST_EXPIRED' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.clinical_privileges SET status=v_new,decided_by=p_approver,decided_at=clock_timestamp(),decision_note=p_note WHERE privilege_id=p_priv;
 PERFORM medicuria_identity.m33s_audit(p_cell,CASE WHEN p_approve THEN 'PRIVILEGE_APPROVED' ELSE 'PRIVILEGE_REJECTED' END,p_fac,p_priv,p_approver);
 RETURN v_new;
END $$;
-- S06
CREATE OR REPLACE FUNCTION medicuria_identity.revoke_staff_session(p_session uuid,p_cell uuid,p_fac uuid,p_by uuid,p_reason text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE s medicuria_identity.staff_session_registry;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'SESSION_REVOKE');
 IF p_reason IS NULL OR length(btrim(p_reason))<5 OR length(p_reason)>500 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO s FROM medicuria_identity.staff_session_registry WHERE session_ref=p_session AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF s.revoked_at IS NOT NULL THEN RETURN; END IF;
 UPDATE medicuria_identity.staff_session_registry SET revoked_at=clock_timestamp(),revoked_by=p_by,revoke_reason=p_reason WHERE session_ref=p_session;
 PERFORM medicuria_identity.m33s_audit(p_cell,'SESSION_REVOKED',p_fac,p_session,p_by);
END $$;
-- Consulted by the P03 session verifier: a session is usable only if registered, not revoked, not expired.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_session_usable(p_cell uuid,p_fac uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT COALESCE((SELECT revoked_at IS NULL AND expires_at>clock_timestamp() FROM medicuria_identity.staff_session_registry
  WHERE session_ref=p_session AND cell_id=p_cell AND facility_id=p_fac),false) $$;

DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['m33_authorities','m33_role_catalog','m33_procedure_catalog','workforce_accounts','clinical_privileges','staff_session_registry','m33_screens_audit']
 LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('GRANT SELECT ON medicuria_identity.%I TO medicuria_identity_m33_screens_runtime',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33s_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33s_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_m33_screens_runtime;
DO $fn$
DECLARE sig text;
BEGIN
 FOREACH sig IN ARRAY ARRAY[
  'submit_workforce_account(uuid,uuid,uuid,uuid,text,text,text,text,text[],timestamptz,uuid)',
  'verify_workforce_account(uuid,uuid,uuid,uuid,boolean)',
  'request_clinical_privilege(uuid,uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,uuid)',
  'decide_clinical_privilege(uuid,uuid,uuid,uuid,boolean,text)',
  'revoke_staff_session(uuid,uuid,uuid,uuid,text)',
  'm33s_audit(uuid,text,uuid,uuid,uuid)']
 LOOP
  EXECUTE format('ALTER FUNCTION medicuria_identity.%s SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity',sig);
  EXECUTE format('REVOKE ALL ON FUNCTION medicuria_identity.%s FROM PUBLIC',sig);
  IF sig NOT LIKE 'm33s_audit%' THEN
   EXECUTE format('GRANT EXECUTE ON FUNCTION medicuria_identity.%s TO medicuria_identity_m33_screens_runtime',sig); END IF;
 END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_session_usable(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.staff_session_usable(uuid,uuid,uuid) TO medicuria_identity_m33_screens_runtime;
COMMIT;
