-- MEDICURIA R1240 (runtime-authority overlay) - the hospital stay (V1240): round times, the discharge taken back, the care plan setting. Apply after V1240, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1240';
 END IF;
END $guard$;
CREATE POLICY medication_round_times_select ON medication_round_times FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY medication_round_times_insert ON medication_round_times FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_round_times TO medicuria_clinical_runtime;
CREATE POLICY adt_discharge_cancellations_select ON adt_discharge_cancellations FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY adt_discharge_cancellations_insert ON adt_discharge_cancellations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND cancelled_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON adt_discharge_cancellations TO medicuria_clinical_runtime;
CREATE POLICY nursing_care_plan_settings_select ON nursing_care_plan_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY nursing_care_plan_settings_insert ON nursing_care_plan_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_care_plan_settings TO medicuria_clinical_runtime;
CREATE POLICY m08_round_times_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_round_times' AND event_type IN ('medication.round_times.changed') AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
CREATE POLICY m04_discharge_cancelled_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='discharge_cancellation' AND event_type IN ('discharge.cancelled') AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
CREATE POLICY m10_care_plan_settings_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_care_plan_settings' AND event_type IN ('nursing_care_plan.settings_changed') AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT EXECUTE ON FUNCTION medication_round_times_valid(text), nursing_care_plan_second_person(uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
