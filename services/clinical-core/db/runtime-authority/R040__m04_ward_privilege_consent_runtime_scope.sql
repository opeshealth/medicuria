-- MEDICURIA R040 (runtime-authority overlay, NOT a schema migration) - M04 ward privilege grants and admission consent: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V042, as the migration owner. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R040';
 END IF;
END $guard$;

CREATE POLICY m04_grant_select ON ward_staff_grants FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_grant_insert ON ward_staff_grants FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND granted_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND revoked_at IS NULL);
CREATE POLICY m04_grant_revoke ON ward_staff_grants FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND revoked_at IS NULL) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND revoked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_consent_select ON admission_consents FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_consent_insert ON admission_consents FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON ward_staff_grants, admission_consents TO medicuria_clinical_runtime;
GRANT UPDATE (revoked_by,revoked_at) ON ward_staff_grants TO medicuria_clinical_runtime;
COMMIT;
