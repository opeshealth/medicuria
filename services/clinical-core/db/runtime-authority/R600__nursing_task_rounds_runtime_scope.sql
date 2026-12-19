-- MEDICURIA R600 (runtime-authority overlay) - nursing task rounds (V600): the repeat-stopped and round-skipped outbox
-- events for the runtime role. Table grants on nursing_tasks / nursing_task_events are unchanged (R082/R496).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R600';
 END IF;
END $guard$;
CREATE POLICY m10_task_rounds_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_task' AND event_type IN ('nursing_task.repeat_stopped','nursing_task.round_skipped')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
