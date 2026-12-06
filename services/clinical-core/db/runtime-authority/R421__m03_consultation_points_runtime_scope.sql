-- MEDICURIA R421 (runtime-authority overlay) - consultation points and queues for medicuria_clinical_runtime. Apply AFTER V421.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R421';
 END IF;
END $guard$;
CREATE POLICY consultation_points_select ON consultation_points FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_point_staff_select ON consultation_point_staff FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_queue_entries_select ON consultation_queue_entries FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_points_insert ON consultation_points FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_points_update ON consultation_points FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND updated_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_point_staff_insert ON consultation_point_staff FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND assigned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_point_staff_update ON consultation_point_staff FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND removed_at IS NULL) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND removed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_queue_entries_insert ON consultation_queue_entries FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_queue_entries_update ON consultation_queue_entries FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND updated_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_audit_insert ON consultation_audit FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON consultation_points, consultation_point_staff, consultation_queue_entries TO medicuria_clinical_runtime;
GRANT UPDATE (name_en,name_fr,department,active,qr_token,revision,updated_by,updated_at) ON consultation_points TO medicuria_clinical_runtime;
GRANT UPDATE (removed_by,removed_at) ON consultation_point_staff TO medicuria_clinical_runtime;
GRANT UPDATE (state,triage_case_id,encounter_id,priority_code,emergency,payment_state,revision,called_at,started_at,ended_at,end_reason,updated_by,updated_at) ON consultation_queue_entries TO medicuria_clinical_runtime;
GRANT INSERT ON consultation_audit TO medicuria_clinical_runtime;
COMMIT;
