-- MEDICURIA R1062 (runtime-authority overlay) - approval mode and proposals of the device-reading setting. Apply after V1062.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1062';
 END IF;
END $guard$;
CREATE POLICY odv_mode_select ON observation_device_verification_approval_mode FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY odv_mode_insert ON observation_device_verification_approval_mode FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON observation_device_verification_approval_mode TO medicuria_clinical_runtime;
CREATE POLICY odv_prop_select ON observation_device_verification_proposals FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY odv_prop_insert ON observation_device_verification_proposals FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='PROPOSED');
CREATE POLICY odv_prop_update ON observation_device_verification_proposals FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON observation_device_verification_proposals TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at) ON observation_device_verification_proposals TO medicuria_clinical_runtime;
CREATE POLICY m06_device_proposal_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='observation_device_verification_setting' AND event_type IN ('observation.device_verification_setting.proposed','observation.device_verification_setting.decided','observation.device_verification_mode.changed')
  AND aggregate_revision>=1 AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
