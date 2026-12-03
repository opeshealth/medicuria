-- MEDICURIA R101 (runtime-authority overlay) - M12 imaging requests, screening review, accession counter: scoped policies and least-privilege grants for medicuria_clinical_runtime. DARK GATED BUILD (Issue #71).
-- Apply AFTER V001-V104. Scope (tenant, facility, actor) is the session setting bound from the verified bearer; actor-bound WITH CHECKs make direct-SQL impersonation of another
-- person fail (the database, not only the service, enforces who may stamp author / verifier / reviewer). Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R101';
 END IF;
END $guard$;
CREATE POLICY m12_req_select ON imaging_requests FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_req_insert ON imaging_requests FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND requester_id=NULLIF(current_setting('app.actor_id',true),'')::uuid AND lifecycle_state='REQUESTED' AND version=1);
CREATE POLICY m12_req_update ON imaging_requests FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND (cancelled_by IS NULL OR cancelled_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON imaging_requests TO medicuria_clinical_runtime;
GRANT UPDATE (lifecycle_state,screening_state,version,cancelled_at,cancelled_by,cancel_reason_code,updated_at) ON imaging_requests TO medicuria_clinical_runtime;
CREATE POLICY m12_rev_select ON imaging_screening_reviews FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_rev_insert ON imaging_screening_reviews FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND reviewer_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_screening_reviews TO medicuria_clinical_runtime;
CREATE POLICY m12_acc_select ON imaging_accession_counters FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_acc_insert ON imaging_accession_counters FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_acc_update ON imaging_accession_counters FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_accession_counters TO medicuria_clinical_runtime;
GRANT UPDATE (next_value) ON imaging_accession_counters TO medicuria_clinical_runtime;
COMMIT;
