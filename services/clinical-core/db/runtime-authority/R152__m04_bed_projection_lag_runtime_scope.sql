-- Medicuria R152 (runtime-authority overlay) - lets the occupancy view measure how far bed_state_projection is behind its bed events. Apply AFTER V042 and R004.
-- Read only, bed events of the bound facility only, and only the columns that identify a revision and its time: no payload, no dispatch state, no other
-- aggregate type. Without this overlay the view reports the projection as UNKNOWN. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R152';
 END IF;
END $guard$;
CREATE POLICY m04_bed_outbox_lag_select ON clinical_outbox FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND aggregate_type='bed');
GRANT SELECT (tenant_id,facility_id,aggregate_type,aggregate_id,aggregate_revision,created_at) ON clinical_outbox TO medicuria_clinical_runtime;
COMMIT;
