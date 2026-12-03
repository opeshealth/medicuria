-- Medicuria R147 (runtime-authority overlay) - M08 and M09 content pins. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V147, R061 and R070. Pins are SELECT + INSERT only, recorded as the acting identity.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R147';
 END IF;
END $guard$;

CREATE POLICY m08_m09_pins_select ON medication_content_pins FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_m09_pins_insert ON medication_content_pins FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_content_pins TO medicuria_clinical_runtime;
COMMIT;
