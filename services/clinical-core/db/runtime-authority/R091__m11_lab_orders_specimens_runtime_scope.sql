-- MEDICURIA R091 (runtime-authority overlay) - M11 laboratory orders and specimens: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V093. GATED BUILD (Issue #71): source-integration only; no hospital approval implied. The module stays disabled in the service layer
-- until MEDICURIA_M11_ENABLED and MEDICURIA_M11_AUTHORIZATION_REF are both configured.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R091';
 END IF;
END $guard$;
CREATE POLICY m11_ord_select ON lab_orders FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_ord_insert ON lab_orders FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='REQUESTED' AND version=1 AND accepted_by IS NULL AND cancelled_by IS NULL AND ordering_clinician_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m11_ord_update ON lab_orders FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('REQUESTED','ACCEPTED','COLLECTED','RECEIVED','PROCESSED','RECOLLECT_REQUIRED'))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (cancelled_by IS NULL OR cancelled_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON lab_orders TO medicuria_clinical_runtime;
GRANT UPDATE (status,version,accepted_by,accepted_at,cancelled_by,cancelled_at,cancel_reason_code) ON lab_orders TO medicuria_clinical_runtime;
CREATE POLICY m11_item_select ON lab_order_items FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_item_insert ON lab_order_items FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND true);
GRANT SELECT,INSERT ON lab_order_items TO medicuria_clinical_runtime;
CREATE POLICY m11_spec_select ON lab_specimens FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_spec_insert ON lab_specimens FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='AWAITING_COLLECTION' AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m11_spec_update ON lab_specimens FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('AWAITING_COLLECTION','COLLECTED'))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((status='COLLECTED' AND collected_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status='RECEIVED' AND received_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status='REJECTED' AND rejected_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
GRANT SELECT,INSERT ON lab_specimens TO medicuria_clinical_runtime;
GRANT UPDATE (status,version,container_code,collected_by,collected_at,identifiers_verified,collect_label_readback,received_by,received_at,receive_label_readback,condition_acceptable,rejected_by,rejected_at,reject_reason_code,reject_config_id,reject_note) ON lab_specimens TO medicuria_clinical_runtime;
COMMIT;
