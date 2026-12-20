-- MEDICURIA R1161 (runtime-authority overlay) - M09 bedside witness (V1161). Apply after V1161, only where the restricted runtime role exists.
-- R070 lets a person write an attestation only as themselves. This adds one narrow case: the nurse at the bedside records an attestation of ANOTHER person,
-- as BEDSIDE_PIN, in the nurse's own name (recorded_by). The V1161 checks and guard tie it to the nurse's own valid check. Table grants are R070's
-- (SELECT and INSERT on the whole table), so the new columns need none.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1161';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m09_witness_bedside_insert ON medication_dose_witness_attestations;
CREATE POLICY m09_witness_bedside_insert ON medication_dose_witness_attestations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND verification_mode='BEDSIDE_PIN' AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND witness_id<>recorded_by);
COMMIT;
