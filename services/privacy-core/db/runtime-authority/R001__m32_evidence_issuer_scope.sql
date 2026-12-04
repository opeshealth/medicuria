-- MEDICURIA M32 R001 (runtime-authority overlay, NOT a schema migration): least-privilege scope for the dedicated evidence issuer login.
-- Apply AFTER the V-migrations, as the migration owner. The deployment creates the login with its own credential: this file holds no password.
-- medicuria_privacy_runtime gains nothing here and stays SELECT-only on authority_evidence. The two logins may not be members of each other.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_evidence_issuer') THEN
  RAISE EXCEPTION 'provision medicuria_privacy_evidence_issuer (LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS, non-owner) before applying R001';
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit OR NOT rolcanlogin FROM pg_roles
     WHERE rolname='medicuria_privacy_evidence_issuer') THEN
  RAISE EXCEPTION 'medicuria_privacy_evidence_issuer must be a NOINHERIT login and not superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles b ON b.oid=m.member
   WHERE (a.rolname='medicuria_privacy_evidence_issuer' AND b.rolname='medicuria_privacy_runtime')
      OR (a.rolname='medicuria_privacy_runtime' AND b.rolname='medicuria_privacy_evidence_issuer')) THEN
  RAISE EXCEPTION 'medicuria_privacy_runtime and medicuria_privacy_evidence_issuer must be separate logins';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner
   WHERE n.nspname='medicuria_privacy' AND r.rolname='medicuria_privacy_evidence_issuer') THEN
  RAISE EXCEPTION 'medicuria_privacy_evidence_issuer must not own privacy tables';
 END IF;
END $guard$;
GRANT USAGE ON SCHEMA medicuria_privacy TO medicuria_privacy_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_privacy.authority_evidence TO medicuria_privacy_evidence_issuer;
GRANT UPDATE(revoked_at) ON medicuria_privacy.authority_evidence TO medicuria_privacy_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_privacy.evidence_requests TO medicuria_privacy_evidence_issuer;
GRANT UPDATE(state,decided_by,decision_command,decided_at,decision_reason,proof_id,signature_key_id,signature,
 revoked_by,revoke_command,revoked_at,revocation_reason) ON medicuria_privacy.evidence_requests TO medicuria_privacy_evidence_issuer;
GRANT SELECT,INSERT ON medicuria_privacy.evidence_settings TO medicuria_privacy_evidence_issuer;
GRANT UPDATE(state,decided_by,decide_command,decided_at) ON medicuria_privacy.evidence_settings TO medicuria_privacy_evidence_issuer;
GRANT INSERT ON medicuria_privacy.audit_events,medicuria_privacy.outbox TO medicuria_privacy_evidence_issuer;
-- Every medicuria_privacy table already carries the cell and facility policy cell_facility_boundary for all roles (V001, V006); nothing is added here.
COMMIT;
