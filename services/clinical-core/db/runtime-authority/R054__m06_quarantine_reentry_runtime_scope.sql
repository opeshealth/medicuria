-- MEDICURIA R054 (runtime-authority overlay) - M06 quarantine re-entry: least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V054 and R050. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R054';
 END IF;
END $guard$;
-- the single re-entry mark on a RELEASED, not yet re-entered quarantine, in scope, by the acting user
CREATE POLICY m06_quar_reenter ON observation_quarantine FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='RELEASED' AND reentered_at IS NULL)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='RELEASED' AND reentered_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT UPDATE (reentered_by,reentered_at) ON observation_quarantine TO medicuria_clinical_runtime;
CREATE POLICY m06_reentry_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='observation_quarantine' AND event_type='observation.quarantine_reentered' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
