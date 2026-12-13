-- MEDICURIA R509 (runtime-authority overlay) - M09 bedside co-signature. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Apply AFTER V509 and R070.
-- R070 let a runtime session write an attestation only in its own name (witness_id = actor). A bedside co-signature is entered by the administering
-- nurse for a witness whose PIN the staff sign-in service has just verified: it may name another witness only as BEDSIDE_PIN, with recorded_by = the
-- acting identity and a witness who is not that identity. The V509 guard adds the facility setting and the witness's authority grant.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R509';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m09_witness_insert ON medication_dose_witness_attestations;
CREATE POLICY m09_witness_insert ON medication_dose_witness_attestations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((witness_method='OWN_SESSION' AND witness_id=NULLIF(current_setting('app.actor_id',true),'')::uuid)
    OR (witness_method='BEDSIDE_PIN' AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND witness_id<>recorded_by)));
CREATE POLICY m09_witness_settings_select ON medication_witness_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
-- Writing the setting is an administrator's act outside the runtime role until its write API exists (FILES.md, facility settings: state gap).
GRANT SELECT ON medication_witness_settings TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION medication_bedside_witness_allowed(uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
