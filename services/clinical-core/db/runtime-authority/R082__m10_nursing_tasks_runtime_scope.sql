-- MEDICURIA R082 (runtime-authority overlay) - M10 nursing tasks: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- GATED BUILD (Issue #71): apply AFTER V001-V083. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R082';
 END IF;
END $guard$;
CREATE POLICY m10_task_select ON nursing_tasks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_tev_select ON nursing_task_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_task_insert ON nursing_tasks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PLANNED' AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_task_update ON nursing_tasks FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_tev_insert ON nursing_task_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND (actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid OR event_type='ESCALATED'));
GRANT SELECT,INSERT ON nursing_tasks, nursing_task_events TO medicuria_clinical_runtime;
GRANT UPDATE (status,assigned_to,assigned_by,assigned_at,assignment_shift_id,outcome_by,outcome_at,outcome_shift_id,outcome_note,exception_reason_code,verified_by,verified_at,cancelled_by,cancelled_at,cancel_reason_code,escalated_at,version) ON nursing_tasks TO medicuria_clinical_runtime;
CREATE POLICY m10_task_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_task' AND event_type IN ('nursing_task.created','nursing_task.assigned','nursing_task.reassigned','nursing_task.performed','nursing_task.not_done','nursing_task.verified','nursing_task.cancelled','nursing_task.escalation_required')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
