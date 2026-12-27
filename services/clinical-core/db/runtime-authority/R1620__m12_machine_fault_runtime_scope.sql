-- MEDICURIA R1620 (runtime-authority overlay) - the runtime role may write the outbox event of a broken imaging machine (its code and state only),
-- which ImagingAlertRelay hands to the maintenance role. The other imaging events have their own policies (R104, R522, R1399, R1535).
-- Apply AFTER V1620 and before the service. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1620';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m12_machine_fault_outbox_insert ON clinical_outbox;
CREATE POLICY m12_machine_fault_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='imaging' AND event_type='imaging.machine_fault' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
