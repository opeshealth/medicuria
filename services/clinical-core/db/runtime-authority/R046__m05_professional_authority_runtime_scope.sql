-- MEDICURIA R046 (runtime-authority overlay) - M05 professional-authority registry. Apply AFTER V001-V046. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R046';
 END IF;
END $guard$;
CREATE POLICY m05_auth_select ON professional_authority_grants FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_auth_insert ON professional_authority_grants FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND revoked_at IS NULL AND granted_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m05_auth_revoke ON professional_authority_grants FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND revoked_at IS NULL)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND revoked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m05_auth_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='professional_authority' AND event_type IN ('authority.granted','authority.revoked')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON professional_authority_grants TO medicuria_clinical_runtime;
GRANT UPDATE (revoked_by,revoked_at,revoke_reason) ON professional_authority_grants TO medicuria_clinical_runtime;
COMMIT;
