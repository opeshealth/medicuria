-- MEDICURIA R962 (runtime-authority overlay) - M06 observation correction worklist. Apply after V962, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R962';
 END IF;
END $guard$;
CREATE POLICY m06_correction_queue_select ON observation_correction_queue FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m06_correction_queue_insert ON observation_correction_queue FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='PENDING');
CREATE POLICY m06_correction_queue_update ON observation_correction_queue FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON observation_correction_queue TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,decision_reason) ON observation_correction_queue TO medicuria_clinical_runtime;
CREATE POLICY m06_correction_queue_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='observation_correction' AND event_type IN ('observation.correction.recorded','observation.correction.decided')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
