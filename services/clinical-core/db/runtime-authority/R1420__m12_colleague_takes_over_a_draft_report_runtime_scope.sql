-- MEDICURIA R1420 (runtime-authority overlay) - taking over an imaging report draft (V1420) for medicuria_clinical_runtime. Apply AFTER V1420.
-- Somebody other than the author may close a draft, in their own name and with nothing else changed (the V1420 trigger checks the text).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1420';
 END IF;
END $guard$;
CREATE POLICY m12_rpt_take_over ON imaging_report_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='DRAFT' AND author_id<>NULLIF(current_setting('app.actor_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='RETURNED' AND returned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND author_id<>NULLIF(current_setting('app.actor_id',true),'')::uuid);
COMMIT;
