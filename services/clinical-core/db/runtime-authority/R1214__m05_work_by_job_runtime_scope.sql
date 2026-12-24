-- MEDICURIA R1214 (runtime-authority overlay) - M05 work by job (V1214) for medicuria_clinical_runtime: read and append in the caller's own facility,
-- as the signed-in person only. Apply AFTER V1214. Who may change the setting is checked by the service (authority:grant).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1214';
 END IF;
END $guard$;
CREATE POLICY m05_job_setting_select ON professional_authority_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_job_setting_insert ON professional_authority_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m05_job_use_select ON professional_authority_job_uses FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_job_use_insert ON professional_authority_job_uses FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND practitioner_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON professional_authority_settings,professional_authority_job_uses TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION professional_authority_by_job(uuid,uuid,uuid,text[]),professional_authority_require(uuid,uuid,uuid,text[],timestamptz,text,text) TO medicuria_clinical_runtime;
COMMIT;
