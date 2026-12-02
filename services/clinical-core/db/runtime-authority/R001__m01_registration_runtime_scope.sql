-- MEDICURIA R001 (runtime-authority overlay, NOT a schema migration) - M01 registration: runtime allow-policies and least-privilege grants for the EXISTING registration tables.
-- Lives outside db/migration on purpose: tools/audit_postgres_migrations.py forbids GRANT and CREATE POLICY in the authority-free schema
-- migrations, and that rule is the integration lead's. Apply AFTER V001-V022, only where the runtime role is provisioned.
-- Additive only: no table, column or constraint of V001-V022 is changed. Until now every M01 table was FORCE RLS with NO policy and NO grant
-- (default deny), so the registration code path (RegistrationJdbc) could never run against PostgreSQL. This migration supplies the missing,
-- narrowly scoped counterpart for one restricted runtime role. It is source-integration only: no hospital role provisioning, identity
-- issuer, consent policy or deployment approval is implied.
-- Scope contract (already used by facility.ScopedDbTransaction): transaction-local settings app.tenant_id and app.facility_id, set by the
-- server from a verified identity, never from a request. Apply as the migration owner; the runtime login must be non-owner, NOBYPASSRLS.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime (LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT, non-owner) before applying R001';
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'medicuria_clinical_runtime must not be superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION';
 END IF;
END $guard$;

-- Provisional registration may create a patient at the actor's home facility only, in the initial state. Identity-status changes
-- (VERIFIED, MERGED) are NOT granted: they belong to the reviewed, maker-checker identity path.
CREATE POLICY m01_registration_select ON patient_master_index FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND home_facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_registration_insert ON patient_master_index FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND home_facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND identity_status='PROVISIONAL' AND merged_into_patient_id IS NULL AND revision=1);

CREATE POLICY m01_demographics_select ON patient_registration_demographics FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_demographics_insert ON patient_registration_demographics FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);

-- Append-only audit: SELECT and INSERT only (no UPDATE / DELETE grant exists).
CREATE POLICY m01_audit_select ON patient_registration_audit FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_audit_insert ON patient_registration_audit FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);

CREATE POLICY m01_claim_select ON patient_registration_command_claim FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_claim_insert ON patient_registration_command_claim FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);

-- Duplicate-candidate lookups are READ-ONLY for the runtime role; the keyed-HMAC index is populated by a reviewed indexing service.
CREATE POLICY m01_lookup_select ON patient_identity_lookup FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);

-- Shared transactional outbox (V002): INSERT of exactly the registration event, in scope, undelivered. No read, no update, no delete:
-- dispatch and delivery marking stay with a separate reviewed dispatcher role.
CREATE POLICY m01_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient' AND event_type='patient.registered.provisional' AND aggregate_revision=1
  AND delivered_at IS NULL AND delivery_attempts=0);

GRANT SELECT,INSERT ON patient_master_index, patient_registration_demographics, patient_registration_audit, patient_registration_command_claim TO medicuria_clinical_runtime;
GRANT SELECT ON patient_identity_lookup TO medicuria_clinical_runtime;
GRANT INSERT ON clinical_outbox TO medicuria_clinical_runtime;
-- Deliberately NOT granted: patient_identifier_tokens (needs the approved keyed blind-index service) and patient_consent_records
-- (needs the consent-law decision); review tables stay with the review-path role.
COMMIT;
