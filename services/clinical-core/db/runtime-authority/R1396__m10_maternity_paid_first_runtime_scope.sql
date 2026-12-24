-- MEDICURIA R1396 (runtime-authority overlay) - planned maternity care that is paid first (V1396) for medicuria_clinical_runtime. Apply AFTER V1396, before the
-- clinical service that writes it starts. No DELETE; only the columns of a step can be updated. The billing reader gets the columns it charges from.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1396';
 END IF;
END $guard$;
CREATE POLICY m10_maternity_planned_care_select ON maternity_planned_care FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_maternity_planned_care_insert ON maternity_planned_care FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND planned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_maternity_planned_care_update ON maternity_planned_care FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 -- whoever takes the step is the signed-in person
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND COALESCE(ended_by,started_by)=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT, INSERT ON maternity_planned_care TO medicuria_clinical_runtime;
GRANT UPDATE (state,payment_basis,payment_state,payment_reason,start_command_id,started_by,started_at,end_command_id,ended_by,ended_at,end_reason) ON maternity_planned_care TO medicuria_clinical_runtime;
CREATE POLICY m10_maternity_v1396_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='maternity_planned_care'
  AND event_type IN ('nursing_maternity.care_planned','nursing_maternity.care_started','nursing_maternity.care_started_unpaid','nursing_maternity.care_recorded','nursing_maternity.care_cancelled')
  AND delivered_at IS NULL AND delivery_attempts=0);
-- The same lines are in operations-core/db/source-authority/clinical__m19_capture.sql for a new installation.
DO $reader$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_m19_capture_reader') THEN
  GRANT SELECT (tenant_id,facility_id,plan_id,kind,patient_id,birth_mode,planned_at,state,ended_at) ON maternity_planned_care TO medicuria_m19_capture_reader;
  DROP POLICY IF EXISTS m19_capture_read ON maternity_planned_care;
  CREATE POLICY m19_capture_read ON maternity_planned_care FOR SELECT TO medicuria_m19_capture_reader
   USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
 END IF;
END $reader$;
COMMIT;
