-- MEDICURIA R1187 (runtime-authority overlay) - M12 arrival safety screening (V1187): scoped policies and append-only grants for
-- medicuria_clinical_runtime. The row's author is the session actor. Apply AFTER V1187.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1187';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='imaging_arrival_screenings'::regclass AND relrowsecurity AND relforcerowsecurity) THEN
  RAISE EXCEPTION 'row-level security must be forced on imaging_arrival_screenings';
 END IF;
END $guard$;
CREATE POLICY m12_arrival_screen_select ON imaging_arrival_screenings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_arrival_screen_insert ON imaging_arrival_screenings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_arrival_screenings TO medicuria_clinical_runtime;
COMMIT;
