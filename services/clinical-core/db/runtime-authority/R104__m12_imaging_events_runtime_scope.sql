-- MEDICURIA R104 (runtime-authority overlay) - M12 imaging event ledger and outbox events: scoped policies and least-privilege grants for medicuria_clinical_runtime. DARK GATED BUILD (Issue #71).
-- Apply AFTER V001-V104. Scope (tenant, facility, actor) is the session setting bound from the verified bearer; actor-bound WITH CHECKs make direct-SQL impersonation of another
-- person fail (the database, not only the service, enforces who may stamp author / verifier / reviewer). Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R104';
 END IF;
END $guard$;
CREATE POLICY m12_evt_select ON imaging_events FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_evt_insert ON imaging_events FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_events TO medicuria_clinical_runtime;
CREATE POLICY m12_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='imaging' AND event_type IN ('imaging.requested','imaging.screening_reviewed','imaging.scheduled','imaging.booking_changed','imaging.acquired','imaging.cancelled',
   'imaging.report_submitted','imaging.report_verified','imaging.report_amended','imaging.report_returned','imaging.critical_finding')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
