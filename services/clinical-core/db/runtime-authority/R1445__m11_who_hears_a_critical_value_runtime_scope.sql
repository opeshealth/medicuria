-- MEDICURIA R1445 (runtime-authority overlay) - M11: the message of a critical value to the responsible doctor and the ward (V1445).
-- One more event of the existing aggregate lab_notice, identifiers only, relayed to M37 by LabNotificationRelay. Apply BEFORE the service version that
-- writes it: without it a critical value is refused.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1445';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m11_critical_team_outbox_insert ON clinical_outbox;
CREATE POLICY m11_critical_team_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_notice' AND event_type='lab.notice.critical_team'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
