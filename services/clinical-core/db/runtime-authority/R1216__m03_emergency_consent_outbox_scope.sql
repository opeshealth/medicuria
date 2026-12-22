-- MEDICURIA R1216 (runtime-authority overlay) - M03 emergency arrivals tell the privacy service that consent could not be taken yet.
-- One outbox aggregate (emergency_consent), identifiers only, written in the transaction of the emergency intake and relayed to M32 by
-- EmergencyConsentRelay, which opens the consent follow-up. No table, column or grant is added, so there is no V1216.
-- Apply before the service version that writes these events: without this policy the emergency intake is refused.
-- Rollback: DROP POLICY m03_emergency_consent_outbox_insert ON clinical_outbox;
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1216';
 END IF;
END $guard$;
CREATE POLICY m03_emergency_consent_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='emergency_consent' AND event_type='emergency.consent.not_possible'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
