-- MEDICURIA R1167 (runtime-authority overlay) - M11 analyser result acceptance and telephoned critical acknowledgement (V1167). Apply after V1167,
-- only where the restricted runtime role exists. Acceptances are append-only: SELECT and INSERT, in the actor's own name.
-- lab_settings_versions and lab_result_verifications have table-wide INSERT (R512, R092), so their new columns need no grant.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1167';
 END IF;
END $guard$;
CREATE POLICY m11_acceptance_select ON lab_result_acceptances FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_acceptance_insert ON lab_result_acceptances FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND accepted_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_result_acceptances TO medicuria_clinical_runtime;
GRANT UPDATE (ack_channel,told_staff_id) ON lab_critical_notifications TO medicuria_clinical_runtime;
CREATE POLICY m11_acceptance_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_result_acceptance' AND event_type='lab.result.accepted' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
