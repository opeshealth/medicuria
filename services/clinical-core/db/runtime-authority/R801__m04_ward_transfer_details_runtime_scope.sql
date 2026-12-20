-- MEDICURIA R801 (runtime-authority overlay) - M04 transfer request details (V801). Apply after V801 and R002, only where the restricted
-- runtime role exists. SELECT and INSERT only: the table is append-only. Every insert is bound to the session's tenant, facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R801';
 END IF;
END $guard$;
CREATE POLICY ward_transfer_details_select ON ward_transfer_details FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY ward_transfer_details_insert ON ward_transfer_details FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_transfer_details_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='transfer_details' AND event_type='transfer.details_recorded' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON ward_transfer_details TO medicuria_clinical_runtime;
COMMIT;
