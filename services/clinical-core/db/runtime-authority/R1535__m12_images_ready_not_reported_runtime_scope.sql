-- MEDICURIA R1535 (runtime-authority overlay) - the runtime role may write the outbox event of V1535: images that nobody reported.
-- The other imaging events have their own policies (R104, R522, R1399); this one names only the new event. Apply AFTER V1535. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1535';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m12_unreported_outbox_insert ON clinical_outbox;
CREATE POLICY m12_unreported_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='imaging' AND event_type='imaging.images_unreported' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
