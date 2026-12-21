-- MEDICURIA R1180 (runtime-authority overlay) - incident drafts and added information (V1180), M10 GATED BUILD (Issue #71). Apply AFTER V1180 and R1120.
-- A draft is visible to and writable by its author only. Added information is SELECT and INSERT only, bound to the session's tenant, facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1180';
 END IF;
END $guard$;
CREATE POLICY m10_incident_draft_select ON incident_report_drafts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_incident_draft_insert ON incident_report_drafts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_incident_draft_update ON incident_report_drafts FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON incident_report_drafts TO medicuria_clinical_runtime;
GRANT UPDATE (revision,content,content_digest,last_command_id,authorization_ref,saved_at) ON incident_report_drafts TO medicuria_clinical_runtime;
CREATE POLICY m10_incident_addition_select ON incident_report_additions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_incident_addition_insert ON incident_report_additions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON incident_report_additions TO medicuria_clinical_runtime;
CREATE POLICY m10_incident_extras_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='nursing_incident_draft' AND event_type IN ('nursing_incident_draft.saved','nursing_incident_draft.cleared'))
    OR (aggregate_type='nursing_incident' AND event_type='nursing_incident.information_added'))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
