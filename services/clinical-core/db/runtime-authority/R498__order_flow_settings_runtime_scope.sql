-- MEDICURIA R498 (runtime-authority overlay) - hospital order-flow settings. Apply after V498, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R498';
 END IF;
END $guard$;
CREATE POLICY order_flow_settings_select ON clinical_order_flow_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY order_flow_settings_insert ON clinical_order_flow_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON clinical_order_flow_settings TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION clinical_order_flow_imaging_walk_in(uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
