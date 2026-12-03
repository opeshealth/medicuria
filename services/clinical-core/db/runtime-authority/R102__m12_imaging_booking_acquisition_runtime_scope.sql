-- MEDICURIA R102 (runtime-authority overlay) - M12 imaging booking links and acquisitions: scoped policies and least-privilege grants for medicuria_clinical_runtime. DARK GATED BUILD (Issue #71).
-- Apply AFTER V001-V104. Scope (tenant, facility, actor) is the session setting bound from the verified bearer; actor-bound WITH CHECKs make direct-SQL impersonation of another
-- person fail (the database, not only the service, enforces who may stamp author / verifier / reviewer). Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R102';
 END IF;
END $guard$;
CREATE POLICY m12_bk_select ON imaging_bookings FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_bk_insert ON imaging_bookings FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND booked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='ACTIVE');
CREATE POLICY m12_bk_release ON imaging_bookings FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE') WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='RELEASED' AND released_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_bookings TO medicuria_clinical_runtime;
GRANT UPDATE (status,released_by,released_at,release_reason_code) ON imaging_bookings TO medicuria_clinical_runtime;
CREATE POLICY m12_acq_select ON imaging_acquisitions FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_acq_insert ON imaging_acquisitions FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND performed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_acquisitions TO medicuria_clinical_runtime;
COMMIT;
