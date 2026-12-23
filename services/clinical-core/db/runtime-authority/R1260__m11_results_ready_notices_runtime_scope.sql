-- MEDICURIA R1260 (runtime-authority overlay) - M11: the message that a laboratory order is completely validated.
-- Three outbox events of the existing aggregate lab_notice, identifiers only, relayed to M37 by LabNotificationRelay: results ready (ordering doctor),
-- and results ready or corrected for the ward team of a patient in a bed. Apply after R1246 and BEFORE the service version that writes them:
-- without it the last validation of an order is refused.
-- Rollback (after the older service version is back): DROP POLICY m11_results_ready_outbox_insert ON clinical_outbox;
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1260';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m11_results_ready_outbox_insert ON clinical_outbox;
CREATE POLICY m11_results_ready_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_notice' AND event_type IN ('lab.notice.results_ready','lab.notice.ward_results_ready','lab.notice.ward_results_corrected')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
