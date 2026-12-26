-- MEDICURIA R1452 (runtime-authority overlay) - a colleague takes a consultation over: the first doctor is told.
-- One outbox aggregate (consultation_takeover), identifiers only, written in the transaction of the takeover and relayed to M37 by TriageEscalationRelay.
-- No table changes, so there is no V1452. Apply before the service version that writes this event: without this policy a takeover is refused.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1452';
 END IF;
END $guard$;
CREATE POLICY m03_consultation_takeover_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='consultation_takeover' AND event_type='consultation.taken_over'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
