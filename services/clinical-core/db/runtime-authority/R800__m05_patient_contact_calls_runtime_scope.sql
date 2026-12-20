-- MEDICURIA R800 (runtime-authority overlay) - calls to patients (V800): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V800, R002 (clinical_outbox) and R421 (consultation_audit). SELECT and INSERT only: the table is
-- append-only. Every insert is bound to the session's tenant, facility and actor. Patient coverage is checked by the handler.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R800';
 END IF;
END $guard$;
CREATE POLICY m05_patient_calls_select ON consultation_patient_calls FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_patient_calls_insert ON consultation_patient_calls FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND called_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON consultation_patient_calls TO medicuria_clinical_runtime;
CREATE POLICY m05_patient_calls_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient_contact_call' AND event_type='patient.call.recorded'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
