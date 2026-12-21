-- MEDICURIA R1164 (runtime-authority overlay) - the event of a signed death (V518, V1164). Apply after R041 and R518.
-- AdtWorkflowJdbc.confirmDeath writes clinical_outbox 'death.confirmation.recorded' in the transaction that signs the death. No earlier policy
-- allowed that event (R041 lists only the three outcome events), so the restricted role was refused and the signature rolled back.
-- The table grants of R518 cover the two V1164 columns.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1164';
 END IF;
END $guard$;
CREATE POLICY m04_death_confirmation_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='encounter_outcome' AND event_type='death.confirmation.recorded' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
