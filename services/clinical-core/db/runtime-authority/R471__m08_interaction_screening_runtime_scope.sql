-- MEDICURIA R471 (runtime-authority overlay, NOT a schema migration) - M08 interaction screenings (V471). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V471, as the migration owner. SELECT + INSERT only: a screening is written as the acting identity, so nobody can record a review in another person's name.
-- The new governed configuration kind needs no grant: medication_governed_config keeps its R060 policies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R471';
 END IF;
END $guard$;
CREATE POLICY m08_interaction_screens_select ON medication_interaction_screens FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_interaction_screens_insert ON medication_interaction_screens FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND screened_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_interaction_screens TO medicuria_clinical_runtime;
COMMIT;
