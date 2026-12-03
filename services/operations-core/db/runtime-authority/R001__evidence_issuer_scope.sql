-- MEDICURIA R001 (runtime-authority overlay, NOT a schema migration): least-privilege scope for the dedicated
-- evidence issuer login. Apply AFTER the V-migrations, as the migration owner, only where the role is provisioned.
-- The role is created by the deployment, with its own credential: this file holds no password.
-- medicuria_operations_runtime gains nothing here. It remains SELECT-only on external_evidence.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_operations_evidence_issuer') THEN
  RAISE EXCEPTION 'provision medicuria_operations_evidence_issuer (LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS, non-owner) before applying R001';
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit FROM pg_roles
     WHERE rolname='medicuria_operations_evidence_issuer') THEN
  RAISE EXCEPTION 'medicuria_operations_evidence_issuer must be NOINHERIT and not superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION';
 END IF;
END $guard$;

GRANT USAGE ON SCHEMA medicuria_operations TO medicuria_operations_evidence_issuer;
GRANT SELECT ON medicuria_operations.items TO medicuria_operations_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_operations.external_evidence TO medicuria_operations_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_operations.evidence_issuance_requests TO medicuria_operations_evidence_issuer;
GRANT UPDATE(state,decided_by,decision_command,decided_at,decision_reason,evidence_id)
 ON medicuria_operations.evidence_issuance_requests TO medicuria_operations_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_operations.audit_events TO medicuria_operations_evidence_issuer;
GRANT INSERT ON medicuria_operations.outbox TO medicuria_operations_evidence_issuer;

DO $policy$
DECLARE
 scope text := 'cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid '
            || 'AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid';
 tab text;
BEGIN
 EXECUTE format('CREATE POLICY evidence_issuer_read ON medicuria_operations.items FOR SELECT TO medicuria_operations_evidence_issuer USING(%s)',scope);
 FOREACH tab IN ARRAY ARRAY['external_evidence','evidence_issuance_requests','audit_events'] LOOP
  EXECUTE format('CREATE POLICY evidence_issuer_read ON medicuria_operations.%I FOR SELECT TO medicuria_operations_evidence_issuer USING(%s)',tab,scope);
 END LOOP;
 FOREACH tab IN ARRAY ARRAY['external_evidence','evidence_issuance_requests','audit_events','outbox'] LOOP
  EXECUTE format('CREATE POLICY evidence_issuer_insert ON medicuria_operations.%I FOR INSERT TO medicuria_operations_evidence_issuer WITH CHECK(%s)',tab,scope);
 END LOOP;
 EXECUTE format('CREATE POLICY evidence_issuer_decide ON medicuria_operations.evidence_issuance_requests FOR UPDATE TO medicuria_operations_evidence_issuer USING(%s) WITH CHECK(%s)',scope,scope);
END $policy$;
COMMIT;
