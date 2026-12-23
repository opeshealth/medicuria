-- MEDICURIA R1246 (runtime-authority overlay) - M11 laboratory repairs. Apply AFTER V1246 and before the service version that uses them.
-- One more row policy (a received sample may be rejected), one function grant, two outbox events: a value withdrawn or replaced after its doctor was told, and an
-- outside answer sent back. Identifiers only. Without them those commands are refused.
-- Rollback: DROP POLICY m11_spec_reject_received ON lab_specimens; DROP POLICY m11_result_withdrawn_outbox_insert ON clinical_outbox;
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1246';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION lab_own_result_validation(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m11_spec_reject_received ON lab_specimens FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='RECEIVED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='REJECTED' AND rejected_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m11_result_withdrawn_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='lab_notice' AND event_type='lab.notice.result_withdrawn') OR (aggregate_type='lab_sendout' AND event_type='lab.sendout.returned'))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
