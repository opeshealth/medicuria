-- MEDICURIA R177 (runtime-authority overlay) - M05 practitioner registry and credentials. Apply AFTER V177 and R046. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R177';
 END IF;
END $guard$;
CREATE POLICY m05_practitioner_select ON practitioner_registry FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_practitioner_insert ON practitioner_registry FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m05_credential_select ON practitioner_credentials FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_credential_insert ON practitioner_credentials FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m05_credential_update ON practitioner_credentials FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND NULLIF(current_setting('app.actor_id',true),'')::uuid IN (verified_by, revoked_by)
  AND (revoked_by IS NULL OR revoked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
CREATE POLICY m05_practitioner_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='practitioner_credential'
  AND event_type IN ('authority.practitioner_recorded','authority.credential_recorded','authority.credential_verified','authority.credential_rejected','authority.credential_revoked')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON practitioner_registry TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON practitioner_credentials TO medicuria_clinical_runtime;
GRANT UPDATE (verification,verification_ref,verified_by,verified_at,revoked_by,revoked_at,revoke_reason) ON practitioner_credentials TO medicuria_clinical_runtime;
COMMIT;
