-- MEDICURIA R1220 (runtime-authority overlay) - an escalation at triage tells people. Apply AFTER V1220.
-- One outbox aggregate (triage_escalation), identifiers only, written in the transaction of the escalation and relayed to M37 by TriageEscalationRelay.
-- Apply before the service version that writes these events: without this policy "Escalate now" is refused.
-- Rollback: DROP POLICY m03_triage_escalation_outbox_insert ON clinical_outbox;
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1220';
 END IF;
END $guard$;
CREATE POLICY m03_triage_escalation_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='triage_escalation' AND event_type='triage.escalation.raised'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
