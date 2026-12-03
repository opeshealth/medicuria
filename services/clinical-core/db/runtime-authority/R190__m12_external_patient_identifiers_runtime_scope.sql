-- MEDICURIA R190 (runtime-authority overlay) - M12 external patient identifiers: scoped policies and least-privilege grants for medicuria_clinical_runtime. GATED BUILD (Issue #71).
-- Apply AFTER V190. Scope is the session setting bound from the verified staff identity.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R190';
 END IF;
END $guard$;
CREATE POLICY m12_pid_select ON imaging_patient_identifiers FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_pid_propose ON imaging_patient_identifiers FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m12_pid_decide ON imaging_patient_identifiers FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('PROPOSED','ACTIVE'))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND ((status='ACTIVE' AND approved_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
GRANT SELECT,INSERT ON imaging_patient_identifiers TO medicuria_clinical_runtime;
GRANT UPDATE (status,approved_by,approved_at,retired_by,retired_at) ON imaging_patient_identifiers TO medicuria_clinical_runtime;
COMMIT;
