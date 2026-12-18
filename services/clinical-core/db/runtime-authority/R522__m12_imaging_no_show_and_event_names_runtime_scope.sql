-- MEDICURIA R522 (runtime-authority overlay) - M12 imaging no-show (V522): the runtime role may set and clear the no-show record of a
-- request, and the outbox accepts the event names the V509 steps and the no-show write (R104 listed only the original M12 names; the
-- V509 steps vetting, resend, arrival and release had no policy for theirs). Apply AFTER V522. Dark gated build (Issue #71).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R522';
 END IF;
END $guard$;
GRANT UPDATE (no_show_at,no_show_by,no_show_reason_code,no_show_count) ON imaging_requests TO medicuria_clinical_runtime;
CREATE POLICY m12_outbox_v509_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='imaging' AND event_type IN ('imaging.vetted','imaging.order_returned','imaging.order_resent','imaging.arrived','imaging.results_released','imaging.no_show')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
