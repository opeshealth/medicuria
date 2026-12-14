-- MEDICURIA R514 (runtime-authority overlay) - patient-safety incident reports (V514), M10 GATED BUILD (Issue #71):
-- least-privilege grants and scoped policies for medicuria_clinical_runtime. Apply AFTER V001-V514 and R084. SELECT and INSERT only:
-- the two tables are append-only (no UPDATE or DELETE is granted, and the V514 guards refuse both anyway). Every insert is bound to
-- the session's tenant, facility and actor. The audit-chain writes of these commands ride the generic R084 audit policies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R514';
 END IF;
END $guard$;
CREATE POLICY m10_incident_settings_select ON incident_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_incident_settings_insert ON incident_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_incident_reports_select ON incident_reports FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_incident_reports_insert ON incident_reports FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND reported_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON incident_settings, incident_reports TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION incident_default_review_due_hours() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION incident_default_immediate_alert_severities() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION incident_settings_valid(integer,text[]) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION incident_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m10_incident_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='nursing_incident' AND event_type='nursing_incident.reported')
    OR (aggregate_type='nursing_incident_settings' AND event_type='nursing_incident_settings.changed'))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
