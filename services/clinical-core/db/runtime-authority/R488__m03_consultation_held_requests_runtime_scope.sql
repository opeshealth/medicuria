-- MEDICURIA R488 (runtime-authority overlay) - consultation holds (V488) for medicuria_clinical_runtime. Apply AFTER V488.
-- Scoped to the server-bound tenant and facility. The holder is always the recorded holder; a release is recorded by the releasing actor
-- (the signing nurse, or the eligibility relay's system identity), once, on the release columns only. No DELETE grant.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R488';
 END IF;
END $guard$;
CREATE POLICY consultation_held_requests_select ON consultation_held_requests FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_held_requests_insert ON consultation_held_requests FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND held_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND released_at IS NULL);
CREATE POLICY consultation_held_requests_release ON consultation_held_requests FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND released_at IS NULL)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND released_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON consultation_held_requests TO medicuria_clinical_runtime;
GRANT UPDATE (released_by,released_at,release_outcome,release_entry_id) ON consultation_held_requests TO medicuria_clinical_runtime;
COMMIT;
