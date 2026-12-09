-- MEDICURIA R483 (runtime-authority overlay) - M11 laboratory patient calls: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Append-only: SELECT and INSERT only, the caller is always the recorded caller. The outbox may carry lab.patient.called (identifiers only).
BEGIN;
CREATE POLICY m11_call_select ON lab_patient_calls FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_call_insert ON lab_patient_calls FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND called_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_patient_calls TO medicuria_clinical_runtime;
CREATE POLICY m11_call_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_patient_call' AND event_type='lab.patient.called' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
