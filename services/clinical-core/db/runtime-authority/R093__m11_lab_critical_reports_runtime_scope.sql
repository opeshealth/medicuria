-- SYNQORIA R093 (runtime-authority overlay) - M11 laboratory critical results, reports and outbox: scoped policies and least-privilege grants for synqoria_clinical_runtime.
-- Apply AFTER V001-V093. GATED BUILD (Issue #71): source-integration only; no hospital approval implied. The module stays disabled in the service layer
-- until SYNQORIA_M11_ENABLED and SYNQORIA_M11_AUTHORIZATION_REF are both configured.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='synqoria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision synqoria_clinical_runtime before applying R093';
 END IF;
END $guard$;
CREATE POLICY m11_crit_select ON lab_critical_notifications FOR SELECT TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_crit_insert ON lab_critical_notifications FOR INSERT TO synqoria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='OPEN' AND version=1);
CREATE POLICY m11_crit_update ON lab_critical_notifications FOR UPDATE TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('OPEN','ESCALATED'))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (status='ESCALATED' OR (status='ACKNOWLEDGED' AND acknowledged_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR status='ACKNOWLEDGED_BY_TIMEOUT'));
GRANT SELECT,INSERT ON lab_critical_notifications TO synqoria_clinical_runtime;
GRANT UPDATE (status,version,escalated_at,acknowledged_by,acknowledged_at,read_back_confirmed,ack_note) ON lab_critical_notifications TO synqoria_clinical_runtime;
CREATE POLICY m11_att_select ON lab_critical_attempts FOR SELECT TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_att_insert ON lab_critical_attempts FOR INSERT TO synqoria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND attempted_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_critical_attempts TO synqoria_clinical_runtime;
CREATE POLICY m11_rep_select ON lab_reports FOR SELECT TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_rep_insert ON lab_reports FOR INSERT TO synqoria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND released_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_reports TO synqoria_clinical_runtime;
CREATE POLICY m11_repres_select ON lab_report_results FOR SELECT TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_repres_insert ON lab_report_results FOR INSERT TO synqoria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND true);
GRANT SELECT,INSERT ON lab_report_results TO synqoria_clinical_runtime;
-- outbox: laboratory events only (M37 consumes lab.critical.* and lab.report.*; M36 and M31 are references, never writers here)
CREATE POLICY m11_lab_outbox_insert ON clinical_outbox FOR INSERT TO synqoria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='lab_config' AND event_type IN ('lab.config.proposed','lab.config.activated','lab.config.rejected','lab.config.retired'))
    OR (aggregate_type='lab_order' AND event_type IN ('lab.order.requested','lab.order.accepted','lab.order.cancelled','lab.order.recollect_required','lab.order.processed','lab.order.verified'))
    OR (aggregate_type='lab_specimen' AND event_type IN ('lab.specimen.created','lab.specimen.collected','lab.specimen.received','lab.specimen.rejected'))
    OR (aggregate_type='lab_result' AND event_type IN ('lab.result.entered','lab.result.verified','lab.result.returned','lab.result.superseded','lab.result.amended'))
    OR (aggregate_type='lab_critical' AND event_type IN ('lab.critical.created','lab.critical.attempted','lab.critical.acknowledged','lab.critical.escalated','lab.critical.timed_out'))
    OR (aggregate_type='lab_report' AND event_type IN ('lab.report.released','lab.report.amended')))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
