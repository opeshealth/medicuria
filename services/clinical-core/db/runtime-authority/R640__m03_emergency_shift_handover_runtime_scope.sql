-- MEDICURIA R640 (runtime-authority overlay) - M03 emergency shift handover (V640): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V640, R002 (clinical_outbox) and R421 (consultation_audit). SELECT and INSERT only: the tables are
-- append-only. Every insert is bound to the session's tenant, facility and actor. Patient coverage is checked by the handler.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R640';
 END IF;
END $guard$;
CREATE POLICY m03_handover_select ON emergency_shift_handovers FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_handover_insert ON emergency_shift_handovers FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND written_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m03_handover_patients_select ON emergency_shift_handover_patients FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_handover_patients_insert ON emergency_shift_handover_patients FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_handover_accepts_select ON emergency_shift_handover_accepts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_handover_accepts_insert ON emergency_shift_handover_accepts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND accepted_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON emergency_shift_handovers, emergency_shift_handover_patients, emergency_shift_handover_accepts TO medicuria_clinical_runtime;
CREATE POLICY m03_handover_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='emergency_shift_handover'
  AND event_type IN ('emergency.handover.written','emergency.handover.accepted')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
