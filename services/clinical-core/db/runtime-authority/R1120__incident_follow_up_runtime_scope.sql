-- MEDICURIA R1120 (runtime-authority overlay) - incident follow-up (V1120), M10 GATED BUILD (Issue #71). Apply AFTER V1120 and R514.
-- SELECT and INSERT only (append-only; the V1120 guard refuses UPDATE and DELETE anyway). Every insert is bound to the session's tenant,
-- facility and actor. The audit-chain writes ride the generic R084 audit policies; the outbox policy admits only the two follow-up events.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1120';
 END IF;
END $guard$;
CREATE POLICY m10_incident_follow_up_select ON incident_follow_up_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_incident_follow_up_insert ON incident_follow_up_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON incident_follow_up_events TO medicuria_clinical_runtime;
CREATE POLICY m10_incident_follow_up_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_incident' AND event_type IN ('nursing_incident.assigned','nursing_incident.closed')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
