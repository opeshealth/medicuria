-- MEDICURIA R160 (runtime-authority overlay) - M06 observation alerts: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V160. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R160';
 END IF;
END $guard$;
CREATE POLICY m06_alert_select ON observation_alerts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m06_alert_insert ON observation_alerts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND raised_by=NULLIF(current_setting('app.actor_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid);
CREATE POLICY m06_alert_update ON observation_alerts FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON observation_alerts TO medicuria_clinical_runtime;
GRANT UPDATE (route,handoff_event,handoff_status,handoff_ref,handoff_at,escalated_by,escalated_at,acknowledged_by,acknowledged_at,ack_command,action_by,action_at,action_code,action_note_id,action_command,version) ON observation_alerts TO medicuria_clinical_runtime;
CREATE POLICY m06_alert_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (aggregate_type='observation_alert' AND event_type IN ('observation.alert.raised','observation.alert.escalated','observation.alert.acknowledged','observation.alert.action_recorded')
   OR aggregate_type='observation_alert_reminder' AND event_type='observation.alert.reminder')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
