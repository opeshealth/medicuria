-- MEDICURIA R620 (runtime-authority overlay) - M11 outside laboratories, send-outs and send-out events (V620): scoped policies and
-- least-privilege grants for medicuria_clinical_runtime. Apply AFTER V620.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R620';
 END IF;
END $guard$;
CREATE POLICY m11_outside_lab_select ON lab_outside_laboratories FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_outside_lab_insert ON lab_outside_laboratories FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='PROPOSED' AND approved_by IS NULL);
CREATE POLICY m11_outside_lab_update ON lab_outside_laboratories FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (approved_by IS NULL OR approved_by<>proposed_by));
GRANT SELECT,INSERT ON lab_outside_laboratories TO medicuria_clinical_runtime;
GRANT UPDATE (status, version, approved_by, approved_at) ON lab_outside_laboratories TO medicuria_clinical_runtime;
CREATE POLICY m11_sendout_select ON lab_sendouts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_sendout_insert ON lab_sendouts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND requested_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='TO_SEND' AND version=1);
CREATE POLICY m11_sendout_update ON lab_sendouts FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_sendouts TO medicuria_clinical_runtime;
GRANT UPDATE (status, version) ON lab_sendouts TO medicuria_clinical_runtime;
CREATE POLICY m11_sendout_event_select ON lab_sendout_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_sendout_event_insert ON lab_sendout_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND performed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_sendout_events TO medicuria_clinical_runtime;
CREATE POLICY m11_outside_lab_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_outside_laboratory' AND event_type IN ('lab.outside_lab.proposed','lab.outside_lab.approved','lab.outside_lab.retired')
  AND delivered_at IS NULL AND delivery_attempts=0);
CREATE POLICY m11_sendout_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_sendout' AND event_type IN ('lab.sendout.requested','lab.sendout.dispatched','lab.sendout.result_received','lab.sendout.reviewed','lab.sendout.cancelled')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
