-- SYNQORIA R042 (runtime-authority overlay, NOT a schema migration) - M04 bed state projection: scoped policies and grants for the inbox consumer running as synqoria_clinical_runtime.
-- Apply AFTER V001-V042, as the migration owner. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='synqoria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision synqoria_clinical_runtime before applying R042';
 END IF;
END $guard$;

CREATE POLICY m04_bedproj_select ON bed_state_projection FOR SELECT TO synqoria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_bedproj_insert ON bed_state_projection FOR INSERT TO synqoria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_bedproj_update ON bed_state_projection FOR UPDATE TO synqoria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON bed_state_projection TO synqoria_clinical_runtime;
GRANT UPDATE (last_event_type,last_revision,last_event_id,events_applied,updated_at) ON bed_state_projection TO synqoria_clinical_runtime;
COMMIT;
