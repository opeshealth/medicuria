-- MEDICURIA R005 (runtime-authority overlay) - M05 encounter diagnoses: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V025. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R005';
 END IF;
END $guard$;
CREATE POLICY m05_dx_select ON encounter_diagnoses FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_dx_insert ON encounter_diagnoses FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='ACTIVE' AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m05_dx_close ON encounter_diagnoses FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('SUPERSEDED','ENTERED_IN_ERROR') AND closed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m05_dx_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='diagnosis' AND event_type IN ('diagnosis.recorded','diagnosis.superseded','diagnosis.entered_in_error')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON encounter_diagnoses TO medicuria_clinical_runtime;
GRANT UPDATE (status,error_reason,closed_by,closed_at) ON encounter_diagnoses TO medicuria_clinical_runtime;
COMMIT;
