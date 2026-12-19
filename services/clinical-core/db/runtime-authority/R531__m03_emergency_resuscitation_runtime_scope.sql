-- MEDICURIA R531 (runtime-authority overlay) - M03 emergency resuscitation record (V531): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V531, R002 (clinical_outbox) and R421 (consultation_audit). SELECT and INSERT only: the table is append-only.
-- Every insert is bound to the session's tenant, facility and actor. Patient coverage is checked by the handler against the caller's evidence.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R531';
 END IF;
END $guard$;
CREATE POLICY m03_resus_select ON emergency_resuscitation_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_resus_insert ON emergency_resuscitation_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON emergency_resuscitation_events TO medicuria_clinical_runtime;
CREATE POLICY m03_resus_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='emergency_resuscitation'
  AND event_type IN ('emergency.resuscitation.started','emergency.resuscitation.entry_added','emergency.resuscitation.ended')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
