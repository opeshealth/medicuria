-- MEDICURIA R083 (runtime-authority overlay) - M10 nursing handovers: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- GATED BUILD (Issue #71): apply AFTER V001-V083. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R083';
 END IF;
END $guard$;
CREATE POLICY m10_ho_select ON nursing_handovers FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ho_insert ON nursing_handovers FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='SUBMITTED' AND sender_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ho_decide ON nursing_handovers FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_handovers TO medicuria_clinical_runtime;
GRANT UPDATE (status,decision_command_id,decided_by,decided_at,decision_shift_id,decision_reason_code,decision_authorization_ref) ON nursing_handovers TO medicuria_clinical_runtime;
CREATE POLICY m10_ho_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_handover' AND event_type IN ('nursing_handover.submitted','nursing_handover.acknowledged','nursing_handover.rejected','nursing_handover.withdrawn')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
