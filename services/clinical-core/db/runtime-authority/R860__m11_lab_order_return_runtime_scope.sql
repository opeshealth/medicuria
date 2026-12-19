-- MEDICURIA R860 (runtime-authority overlay) - M11 order return to doctor (V860): scoped policies, append-only grants and the
-- lab.order.returned outbox event for medicuria_clinical_runtime. Apply AFTER V860.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R860';
 END IF;
END $guard$;
CREATE POLICY m11_order_return_select ON lab_order_returns FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_order_return_insert ON lab_order_returns FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND returned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_order_returns TO medicuria_clinical_runtime;
CREATE POLICY m11_order_return_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_order' AND event_type='lab.order.returned' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
