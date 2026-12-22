-- MEDICURIA R1211 (runtime-authority overlay, NOT a schema migration) - M08 allergy readings (V1211).
-- Apply AFTER V1211, as the migration owner. SELECT + INSERT only, and only in the signer's own name: nobody can record that another person read the allergies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1211';
 END IF;
END $guard$;
CREATE POLICY m08_allergy_readings_select ON medication_allergy_readings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_allergy_readings_insert ON medication_allergy_readings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND read_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_allergy_readings TO medicuria_clinical_runtime;
COMMIT;
