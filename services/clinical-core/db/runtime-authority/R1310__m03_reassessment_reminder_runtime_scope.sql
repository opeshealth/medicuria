-- Runtime scope for medicuria_clinical_runtime. Apply AFTER V1310 and R1237. One more message of the triage relay: the reassessment of a patient is
-- due. It is written with the priority (or the finished reassessment) and carries the time from which it may be sent; identifiers only.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1310';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m03_reassessment_outbox_insert ON clinical_outbox;
CREATE POLICY m03_reassessment_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='triage_reassessment' AND event_type='triage.reassessment.due' AND next_attempt_at IS NOT NULL
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
