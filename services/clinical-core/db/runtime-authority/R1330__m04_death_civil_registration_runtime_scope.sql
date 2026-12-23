-- MEDICURIA R1330 (runtime-authority overlay) - the civil registration of a death (V1330) for medicuria_clinical_runtime. Apply AFTER V1330 and R518.
-- Read and add only, for the tenant and facility of the transaction and in the person's own name. No change, no removal.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1330';
 END IF;
END $guard$;
DROP POLICY IF EXISTS death_civil_registrations_select ON death_civil_registrations;
CREATE POLICY death_civil_registrations_select ON death_civil_registrations FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS death_civil_registrations_insert ON death_civil_registrations;
CREATE POLICY death_civil_registrations_insert ON death_civil_registrations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON death_civil_registrations TO medicuria_clinical_runtime;
COMMIT;
