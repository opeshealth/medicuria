-- MEDICURIA R515 (runtime-authority overlay) - M10 handover extensions (V515): scoped policies and least-privilege grants for
-- medicuria_clinical_runtime. Apply AFTER V001-V515 and R083/R084. Apply also the additive columns grant note for nursing_handovers:
-- R083 already grants SELECT,INSERT on the whole table and UPDATE on the decision columns, which the ward rows use unchanged.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R515';
 END IF;
END $guard$;
CREATE POLICY m10_ho_settings_select ON nursing_handover_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ho_settings_insert ON nursing_handover_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ward_ho_select ON nursing_ward_handovers FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ward_ho_insert ON nursing_ward_handovers FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='SUBMITTED' AND sender_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ward_ho_decide ON nursing_ward_handovers FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND (decided_by IS NULL OR decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
CREATE POLICY m10_ho_note_select ON nursing_handover_notes FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ho_note_insert ON nursing_handover_notes FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='OPEN' AND sender_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ho_note_ack ON nursing_handover_notes FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND acknowledged_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_handover_settings, nursing_ward_handovers, nursing_handover_notes TO medicuria_clinical_runtime;
GRANT UPDATE (status,decision_command_id,decided_by,decided_at,decision_shift_id,decision_authorization_ref) ON nursing_ward_handovers TO medicuria_clinical_runtime;
GRANT UPDATE (status,ack_command_id,acknowledged_by,acknowledged_at,ack_authorization_ref) ON nursing_handover_notes TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_handover_default_escalation_hours() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_handover_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m10_ho_ext_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='nursing_ward_handover' AND event_type IN ('nursing_ward_handover.submitted','nursing_ward_handover.acknowledged','nursing_ward_handover.partially_acknowledged'))
    OR (aggregate_type='nursing_handover_note' AND event_type IN ('nursing_handover_note.created','nursing_handover_note.acknowledged'))
    OR (aggregate_type='nursing_handover_settings' AND event_type='nursing_handover_settings.changed'))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
