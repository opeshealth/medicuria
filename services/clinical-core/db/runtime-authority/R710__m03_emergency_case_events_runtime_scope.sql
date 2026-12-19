-- MEDICURIA R710 (runtime-authority overlay) - M03 emergency case events (V710): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V710, R002 (clinical_outbox) and R421 (consultation_audit). SELECT and INSERT only: the table is
-- append-only. Every insert is bound to the session's tenant, facility and actor. Patient coverage and the open case are checked by the handler.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R710';
 END IF;
END $guard$;
CREATE POLICY m03_case_events_select ON emergency_case_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_case_events_insert ON emergency_case_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON emergency_case_events TO medicuria_clinical_runtime;
CREATE POLICY m03_case_events_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='emergency_case_event'
  AND event_type='emergency.case.event.recorded'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
