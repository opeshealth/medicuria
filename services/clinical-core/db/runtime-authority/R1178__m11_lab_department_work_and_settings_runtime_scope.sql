-- MEDICURIA R1178 (runtime-authority overlay) - M11 retirement proposals, laboratory tasks and daily control plan (V1178): scoped policies and
-- least-privilege grants. Apply AFTER V1178. lab_settings_versions, lab_result_verifications, lab_reports and lab_sendout_events have table-wide
-- INSERT (R512, R092, R093, R620), so their new columns need no grant.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1178';
 END IF;
END $guard$;
CREATE POLICY m11_retirement_select ON lab_config_retirements FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_retirement_insert ON lab_config_retirements FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='PROPOSED');
CREATE POLICY m11_retirement_update ON lab_config_retirements FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('APPROVED','REJECTED') AND reviewed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_config_retirements TO medicuria_clinical_runtime;
GRANT UPDATE (status,reviewed_by,reviewed_at,review_note) ON lab_config_retirements TO medicuria_clinical_runtime;
CREATE POLICY m11_task_select ON lab_tasks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_task_insert ON lab_tasks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND version=1);
CREATE POLICY m11_task_update ON lab_tasks FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status NOT IN ('DONE','CANCELLED'))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND version>1);
GRANT SELECT,INSERT ON lab_tasks TO medicuria_clinical_runtime;
GRANT UPDATE (status,assigned_to,due_at,version,done_at) ON lab_tasks TO medicuria_clinical_runtime;
CREATE POLICY m11_task_event_select ON lab_task_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_task_event_insert ON lab_task_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND performed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_task_events TO medicuria_clinical_runtime;
CREATE POLICY m11_qc_plan_select ON lab_qc_plan_versions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_qc_plan_insert ON lab_qc_plan_versions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_qc_plan_versions TO medicuria_clinical_runtime;
CREATE POLICY m11_retirement_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_config_retirement' AND event_type IN ('lab.retirement.proposed','lab.retirement.approved','lab.retirement.rejected')
  AND delivered_at IS NULL AND delivery_attempts=0);
CREATE POLICY m11_task_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_task' AND event_type IN ('lab.task.created','lab.task.assigned','lab.task.progressed')
  AND delivered_at IS NULL AND delivery_attempts=0);
CREATE POLICY m11_qc_plan_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_qc_plan' AND event_type IN ('lab.qc_plan.changed')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
