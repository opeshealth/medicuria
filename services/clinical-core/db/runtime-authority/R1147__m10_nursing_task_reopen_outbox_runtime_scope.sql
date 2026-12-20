-- MEDICURIA R1147 (runtime-authority overlay) - the M10 task reopen event may be written to the outbox.
-- V1147 lets a PERFORMED task go back to ASSIGNED (NursingTaskJdbc.reopen). That writes, in one transaction: the task row update
-- (covered by the R082 m10_task_update policy and column grants), a REOPENED ledger row (covered by R082 m10_tev_insert) and a
-- nursing_task.reopened outbox event. No clinical_outbox INSERT policy admitted that event type, so the restricted runtime role was
-- refused with 42501 (mapped to "forbidden"). Same shape as the other nursing_task outbox policies (R082, R496, R600, R1142):
-- own tenant and facility, undelivered, this one event type.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1147';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m10_task_reopen_outbox_insert ON clinical_outbox;
CREATE POLICY m10_task_reopen_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_task' AND event_type='nursing_task.reopened'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
