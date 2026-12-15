-- MEDICURIA R509 (runtime-authority overlay) - M12 imaging critical-finding alerts, settings, vetting, arrival and release
-- steps, and the departmental registers (V509): scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V509. Dark gated build (Issue #71): the module stays off until the hospital configures it.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R509';
 END IF;
END $guard$;
CREATE POLICY m12_img_settings_select ON imaging_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_img_settings_insert ON imaging_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_settings TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION imaging_critical_ack_minutes(uuid,uuid),imaging_critical_escalate_to_role(uuid,uuid),imaging_vetting_required(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m12_crit_alert_select ON imaging_critical_alerts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_crit_alert_insert ON imaging_critical_alerts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_crit_alert_update ON imaging_critical_alerts FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (acknowledged_by IS NULL OR acknowledged_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON imaging_critical_alerts TO medicuria_clinical_runtime;
GRANT UPDATE (status,version,escalated_at,acknowledged_by,acknowledged_at,read_back_confirmed,ack_note) ON imaging_critical_alerts TO medicuria_clinical_runtime;
CREATE POLICY m12_crit_attempt_select ON imaging_critical_attempts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_crit_attempt_insert ON imaging_critical_attempts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND attempted_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_critical_attempts TO medicuria_clinical_runtime;
GRANT UPDATE (vetting_state,vetting_protocol,vetted_by,vetted_at,vetting_return_reason_code,arrived_at,arrived_by,identity_checks,preparation_code,released_at,released_by,released_to_code,release_collector_name,release_identity_checked,priority,contrast_required,version,lifecycle_state,screening_state,updated_at) ON imaging_requests TO medicuria_clinical_runtime;
CREATE POLICY m12_repeat_select ON imaging_repeat_rejects FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_repeat_insert ON imaging_repeat_rejects FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_repeat_rejects TO medicuria_clinical_runtime;
CREATE POLICY m12_machine_select ON imaging_machines FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_machine_insert ON imaging_machines FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_machine_update ON imaging_machines FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_machines TO medicuria_clinical_runtime;
GRANT UPDATE (state_code,next_service_date,version) ON imaging_machines TO medicuria_clinical_runtime;
CREATE POLICY m12_maint_select ON imaging_maintenance_records FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_maint_insert ON imaging_maintenance_records FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND reported_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m12_maint_update ON imaging_maintenance_records FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (updated_by IS NULL OR updated_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON imaging_maintenance_records TO medicuria_clinical_runtime;
GRANT UPDATE (state_code,result_value,note,updated_by,updated_at,version) ON imaging_maintenance_records TO medicuria_clinical_runtime;
CREATE POLICY m12_badge_select ON imaging_dose_badges FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_badge_insert ON imaging_dose_badges FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m12_badge_update ON imaging_dose_badges FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (sent_by IS NULL OR sent_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON imaging_dose_badges TO medicuria_clinical_runtime;
GRANT UPDATE (state_code,sent_by,sent_at) ON imaging_dose_badges TO medicuria_clinical_runtime;
CREATE POLICY m12_stock_select ON imaging_stock_items FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_stock_insert ON imaging_stock_items FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_stock_update ON imaging_stock_items FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_stock_items TO medicuria_clinical_runtime;
GRANT UPDATE (on_hand,minimum) ON imaging_stock_items TO medicuria_clinical_runtime;
CREATE POLICY m12_stock_move_select ON imaging_stock_movements FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_stock_move_insert ON imaging_stock_movements FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_stock_movements TO medicuria_clinical_runtime;
CREATE POLICY m12_crit_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='imaging_critical' AND event_type IN ('imaging.critical_finding_escalated','imaging.critical_finding_acknowledged','imaging.critical_finding_attempted') AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
