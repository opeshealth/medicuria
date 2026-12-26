-- MEDICURIA R1451 (runtime-authority overlay) - closing a pregnancy (V1451): SELECT and INSERT only, bound to the session's tenant, facility and actor,
-- and the event of the closure. Applied together with V1451, before the clinical service that reads the table starts.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1451';
 END IF;
END $guard$;
CREATE POLICY m10_maternity_pregnancy_closures_select ON maternity_pregnancy_closures FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_maternity_pregnancy_closures_insert ON maternity_pregnancy_closures FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND closed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT, INSERT ON maternity_pregnancy_closures TO medicuria_clinical_runtime;
CREATE POLICY m10_maternity_v1451_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='maternity_pregnancy' AND event_type='nursing_maternity.pregnancy_closed'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
