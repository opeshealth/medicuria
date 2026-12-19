-- MEDICURIA R843 (runtime-authority overlay) - M03 ambulance pre-alerts (V843): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V843, R002 (clinical_outbox) and R421 (consultation_audit). SELECT and INSERT only (append-only);
-- every insert is bound to the session's tenant, facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R843';
 END IF;
END $guard$;
CREATE POLICY m03_pre_alerts_select ON emergency_pre_alerts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_pre_alerts_insert ON emergency_pre_alerts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m03_pre_alert_closures_select ON emergency_pre_alert_closures FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_pre_alert_closures_insert ON emergency_pre_alert_closures FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND closed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON emergency_pre_alerts, emergency_pre_alert_closures TO medicuria_clinical_runtime;
CREATE POLICY m03_pre_alert_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='emergency_pre_alert'
  AND event_type IN ('emergency.pre_alert.recorded','emergency.pre_alert.closed')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
