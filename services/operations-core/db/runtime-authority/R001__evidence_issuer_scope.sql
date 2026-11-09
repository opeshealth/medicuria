-- SYNQORIA R001 (runtime-authority overlay, NOT a schema migration): least-privilege scope for the dedicated
-- evidence issuer login. Apply AFTER the V-migrations, as the migration owner, only where the role is provisioned.
-- The role is created by the deployment, with its own credential: this file holds no password.
-- synqoria_operations_runtime gains nothing here. It remains SELECT-only on external_evidence.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='synqoria_operations_evidence_issuer') THEN
  RAISE EXCEPTION 'provision synqoria_operations_evidence_issuer (LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS, non-owner) before applying R001';
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit FROM pg_roles
     WHERE rolname='synqoria_operations_evidence_issuer') THEN
  RAISE EXCEPTION 'synqoria_operations_evidence_issuer must be NOINHERIT and not superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION';
 END IF;
END $guard$;

GRANT USAGE ON SCHEMA synqoria_operations TO synqoria_operations_evidence_issuer;
GRANT SELECT ON synqoria_operations.items TO synqoria_operations_evidence_issuer;
GRANT SELECT,INSERT ON synqoria_operations.external_evidence TO synqoria_operations_evidence_issuer;
GRANT SELECT,INSERT ON synqoria_operations.evidence_issuance_requests TO synqoria_operations_evidence_issuer;
GRANT UPDATE(state,decided_by,decision_command,decided_at,decision_reason,evidence_id)
 ON synqoria_operations.evidence_issuance_requests TO synqoria_operations_evidence_issuer;
GRANT SELECT,INSERT ON synqoria_operations.audit_events TO synqoria_operations_evidence_issuer;
GRANT INSERT ON synqoria_operations.outbox TO synqoria_operations_evidence_issuer;

DO $policy$
DECLARE
 scope text := 'cell_id=NULLIF(current_setting(''synqoria.cell'',true),'''')::uuid '
            || 'AND facility_id=NULLIF(current_setting(''synqoria.facility'',true),'''')::uuid';
 tab text;
BEGIN
 EXECUTE format('CREATE POLICY evidence_issuer_read ON synqoria_operations.items FOR SELECT TO synqoria_operations_evidence_issuer USING(%s)',scope);
 FOREACH tab IN ARRAY ARRAY['external_evidence','evidence_issuance_requests','audit_events'] LOOP
  EXECUTE format('CREATE POLICY evidence_issuer_read ON synqoria_operations.%I FOR SELECT TO synqoria_operations_evidence_issuer USING(%s)',tab,scope);
 END LOOP;
 FOREACH tab IN ARRAY ARRAY['external_evidence','evidence_issuance_requests','audit_events','outbox'] LOOP
  EXECUTE format('CREATE POLICY evidence_issuer_insert ON synqoria_operations.%I FOR INSERT TO synqoria_operations_evidence_issuer WITH CHECK(%s)',tab,scope);
 END LOOP;
 EXECUTE format('CREATE POLICY evidence_issuer_decide ON synqoria_operations.evidence_issuance_requests FOR UPDATE TO synqoria_operations_evidence_issuer USING(%s) WITH CHECK(%s)',scope,scope);
END $policy$;
COMMIT;
