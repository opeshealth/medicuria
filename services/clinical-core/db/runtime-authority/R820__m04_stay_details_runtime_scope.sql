-- MEDICURIA R820 (runtime-authority overlay) - M04 stay details. Apply after V820, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R820';
 END IF;
END $guard$;
CREATE POLICY adt_stay_details_select ON adt_stay_details FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY adt_stay_details_insert ON adt_stay_details FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_stay_details_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='stay_details' AND event_type='stay.details_changed' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON adt_stay_details TO medicuria_clinical_runtime;
GRANT INSERT ON clinical_outbox TO medicuria_clinical_runtime;
COMMIT;
