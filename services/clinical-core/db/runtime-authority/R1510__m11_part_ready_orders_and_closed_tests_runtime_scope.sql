-- MEDICURIA R1510 (runtime-authority overlay) - M11 closed tests and part-ready orders (V1510): scoped policies, append-only grants, the functions the service
-- asks, and two outbox events for medicuria_clinical_runtime. Apply AFTER V1510 and before the service version that uses them.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1510';
 END IF;
END $guard$;
CREATE POLICY m11_test_closure_select ON lab_test_closures FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_test_closure_insert ON lab_test_closures FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND closed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_test_closures TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION lab_test_complete(uuid,uuid,uuid,text,boolean),lab_order_reportable(uuid,uuid,uuid,boolean),lab_item_awaited(uuid,uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m11_part_ready_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='lab_specimen' AND event_type='lab.specimen.closed') OR (aggregate_type='lab_notice' AND event_type='lab.notice.sample_closed'))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
