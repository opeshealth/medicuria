-- MEDICURIA R507 (runtime-authority overlay) - shared ward round (V507), M10 GATED BUILD (Issue #71): least-privilege grants and scoped policies
-- for medicuria_clinical_runtime. Apply AFTER V001-V507 and R084. SELECT and INSERT only: the three tables are append-only (no UPDATE or DELETE
-- is granted, and the V507 guards refuse both anyway). Every insert is bound to the session's tenant, facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R507';
 END IF;
END $guard$;
CREATE POLICY m10_ward_settings_select ON nursing_ward_round_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ward_settings_insert ON nursing_ward_round_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ward_checks_select ON nursing_ward_checks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ward_checks_insert ON nursing_ward_checks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND added_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ward_entries_select ON nursing_ward_check_entries FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ward_entries_insert ON nursing_ward_check_entries FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_ward_round_settings, nursing_ward_checks, nursing_ward_check_entries TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_ward_round_default_diagnosis_checks() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_ward_round_default_worrying_rules() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_ward_round_settings_valid(jsonb,jsonb) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_ward_check_evaluate(jsonb,text,jsonb) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_ward_round_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m10_ward_round_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='nursing_ward_check' AND event_type='nursing_ward_check.added')
    OR (aggregate_type='nursing_ward_check_entry' AND event_type='nursing_ward_check.entry_recorded')
    OR (aggregate_type='nursing_ward_round_settings' AND event_type='nursing_ward_round_settings.changed'))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
