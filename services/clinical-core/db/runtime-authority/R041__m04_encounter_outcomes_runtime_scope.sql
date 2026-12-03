-- MEDICURIA R041 (runtime-authority overlay, NOT a schema migration) - M04 encounter outcomes: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V042, as the migration owner. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R041';
 END IF;
END $guard$;

CREATE POLICY m04_outcome_select ON encounter_outcomes FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_outcome_insert ON encounter_outcomes FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND confirmed_at IS NULL AND withdrawn_at IS NULL);
CREATE POLICY m04_outcome_settle ON encounter_outcomes FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND ((status='CONFIRMED' AND confirmed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status='WITHDRAWN' AND withdrawn_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
CREATE POLICY m04_outcome_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND aggregate_type='encounter_outcome' AND event_type IN ('outcome.proposed','outcome.confirmed','outcome.withdrawn')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON encounter_outcomes TO medicuria_clinical_runtime;
GRANT UPDATE (status,confirm_command_id,confirmed_by,confirmed_at,withdrawn_by,withdrawn_at) ON encounter_outcomes TO medicuria_clinical_runtime;
COMMIT;
