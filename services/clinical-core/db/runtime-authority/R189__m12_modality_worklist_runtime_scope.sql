-- MEDICURIA R189 (runtime-authority overlay) - M12 modality worklist state: scoped policies and least-privilege grants for medicuria_clinical_runtime. GATED BUILD (Issue #71).
-- Apply AFTER V189. Scope is the session setting bound from the verified staff identity.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R189';
 END IF;
END $guard$;
CREATE POLICY m12_mwl_select ON imaging_worklist_entries FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_mwl_insert ON imaging_worklist_entries FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_mwl_update ON imaging_worklist_entries FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_worklist_entries TO medicuria_clinical_runtime;
GRANT UPDATE (wanted,revision,confirmed_revision,attempts,last_reason,lease_id,lease_until,updated_at) ON imaging_worklist_entries TO medicuria_clinical_runtime;
COMMIT;
