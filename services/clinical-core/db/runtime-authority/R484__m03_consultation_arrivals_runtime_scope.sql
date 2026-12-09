-- MEDICURIA R484 (runtime-authority overlay) - consultation arrivals, daily queue numbers and intake questions for medicuria_clinical_runtime. Apply AFTER V484.
-- Every row is scoped to the bound tenant and facility; the writer is always the bound actor. The outbox may carry consultation.arrival.recorded (identifiers and the number only).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R484';
 END IF;
END $guard$;
CREATE POLICY consultation_intake_questions_select ON consultation_intake_questions FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_intake_questions_insert ON consultation_intake_questions FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_intake_questions_update ON consultation_intake_questions FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND updated_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_arrival_counters_select ON consultation_arrival_counters FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_arrival_counters_insert ON consultation_arrival_counters FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_arrival_counters_update ON consultation_arrival_counters FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_arrivals_select ON consultation_arrivals FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_arrivals_insert ON consultation_arrivals FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND updated_by=recorded_by);
CREATE POLICY consultation_arrivals_update ON consultation_arrivals FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND state<>'CANCELLED') WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND updated_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_arrival_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='consultation_arrival' AND event_type IN ('consultation.arrival.recorded','consultation.arrival.identified','consultation.arrival.cancelled') AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON consultation_intake_questions, consultation_arrival_counters, consultation_arrivals TO medicuria_clinical_runtime;
GRANT UPDATE (position,prompt_en,prompt_fr,answer_kind,choices,required,active,revision,updated_by,updated_at) ON consultation_intake_questions TO medicuria_clinical_runtime;
GRANT UPDATE (last_number) ON consultation_arrival_counters TO medicuria_clinical_runtime;
GRANT UPDATE (patient_id,state,admission,entry_id,revision,updated_by,updated_at,cancel_reason) ON consultation_arrivals TO medicuria_clinical_runtime;
COMMIT;
