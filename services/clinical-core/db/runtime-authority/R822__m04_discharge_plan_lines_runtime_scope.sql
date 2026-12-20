-- MEDICURIA R822 (runtime-authority overlay) - M04 discharge plan lines. Apply after V822, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R822';
 END IF;
END $guard$;
CREATE POLICY adt_discharge_plan_lines_select ON adt_discharge_plan_lines FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY adt_discharge_plan_lines_insert ON adt_discharge_plan_lines FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_discharge_plan_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='discharge_plan' AND event_type='discharge.plan_recorded' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON adt_discharge_plan_lines TO medicuria_clinical_runtime;
GRANT INSERT ON clinical_outbox TO medicuria_clinical_runtime;
COMMIT;
