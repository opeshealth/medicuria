-- MEDICURIA R002 (runtime-authority overlay, NOT a schema migration): M27 mortuary evidence scope for the existing dedicated issuer login.
-- Apply AFTER the V-migrations and R001, as the migration owner. The login, its credential and its R001 checks are unchanged; this file holds no password.
-- medicuria_operations_runtime gains nothing here and stays SELECT-only on mortuary_authority_evidence.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_operations_evidence_issuer') THEN
  RAISE EXCEPTION 'provision medicuria_operations_evidence_issuer (LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS, non-owner) before applying R002';
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit OR NOT rolcanlogin FROM pg_roles
     WHERE rolname='medicuria_operations_evidence_issuer') THEN
  RAISE EXCEPTION 'medicuria_operations_evidence_issuer must be a NOINHERIT login and not superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles b ON b.oid=m.member
   WHERE (a.rolname='medicuria_operations_evidence_issuer' AND b.rolname='medicuria_operations_runtime')
      OR (a.rolname='medicuria_operations_runtime' AND b.rolname='medicuria_operations_evidence_issuer')) THEN
  RAISE EXCEPTION 'medicuria_operations_runtime and medicuria_operations_evidence_issuer must be separate logins';
 END IF;
END $guard$;

GRANT USAGE ON SCHEMA medicuria_operations TO medicuria_operations_evidence_issuer;
-- The V006 evidence fence locks the case row (SELECT ... FOR UPDATE), which PostgreSQL allows only with an UPDATE privilege.
-- The column grant exists for that lock alone: the policy below refuses every actual change.
GRANT SELECT ON medicuria_operations.mortuary_cases TO medicuria_operations_evidence_issuer;
GRANT UPDATE(updated_at) ON medicuria_operations.mortuary_cases TO medicuria_operations_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_operations.mortuary_authority_evidence TO medicuria_operations_evidence_issuer;
GRANT UPDATE(revoked_at) ON medicuria_operations.mortuary_authority_evidence TO medicuria_operations_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_operations.mortuary_evidence_requests TO medicuria_operations_evidence_issuer;
GRANT UPDATE(state,decided_by,decision_command,decided_at,decision_reason,proof_id,signature_key_id,signature,
 revoked_by,revoke_command,revoked_at,revocation_reason) ON medicuria_operations.mortuary_evidence_requests TO medicuria_operations_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_operations.mortuary_evidence_settings TO medicuria_operations_evidence_issuer;
GRANT UPDATE(state,decided_by,decide_command,decided_at) ON medicuria_operations.mortuary_evidence_settings TO medicuria_operations_evidence_issuer;
GRANT INSERT ON medicuria_operations.mortuary_audit_events,medicuria_operations.mortuary_outbox TO medicuria_operations_evidence_issuer;

DO $policy$
DECLARE
 scope text := 'cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid '
            || 'AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid';
 tab text;
BEGIN
 EXECUTE format('CREATE POLICY m27_evidence_issuer_read ON medicuria_operations.mortuary_cases FOR SELECT TO medicuria_operations_evidence_issuer USING(%s)',scope);
 EXECUTE format('CREATE POLICY m27_evidence_issuer_lock ON medicuria_operations.mortuary_cases FOR UPDATE TO medicuria_operations_evidence_issuer USING(%s) WITH CHECK(false)',scope);
 FOREACH tab IN ARRAY ARRAY['mortuary_authority_evidence','mortuary_evidence_requests','mortuary_evidence_settings'] LOOP
  EXECUTE format('CREATE POLICY m27_evidence_issuer_scope ON medicuria_operations.%I FOR ALL TO medicuria_operations_evidence_issuer USING(%s) WITH CHECK(%s)',tab,scope,scope);
 END LOOP;
 FOREACH tab IN ARRAY ARRAY['mortuary_audit_events','mortuary_outbox'] LOOP
  EXECUTE format('CREATE POLICY m27_evidence_issuer_insert ON medicuria_operations.%I FOR INSERT TO medicuria_operations_evidence_issuer WITH CHECK(%s)',tab,scope);
 END LOOP;
END $policy$;
COMMIT;
