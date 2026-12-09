-- MEDICURIA R496 (runtime-authority overlay) - M10 directed nursing tasks: least-privilege grants for the V496 columns and the two new outbox
-- events for medicuria_clinical_runtime. GATED BUILD (Issue #71): apply AFTER V001-V496 and R082. Source-integration only; no hospital approval implied.
-- The V082 row policies (tenant and facility bound, created_by = bound actor on insert) keep covering the extended rows.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R496';
 END IF;
END $guard$;
GRANT UPDATE (accepted_by,accepted_at,handover_id) ON nursing_tasks TO medicuria_clinical_runtime;
DROP POLICY IF EXISTS m10_task_direction_outbox_insert ON clinical_outbox;
CREATE POLICY m10_task_direction_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_task' AND event_type IN ('nursing_task.accepted','nursing_task.handed_over')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
