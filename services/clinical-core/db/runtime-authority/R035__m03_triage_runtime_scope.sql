-- MEDICURIA R035 (runtime-authority overlay, NOT a schema migration) - M03 triage: scoped policies and least-privilege grants on the
-- encrypted "secure" triage tables (V017-V019) for medicuria_clinical_runtime, and a minimal publish-state grant for the outbox dispatcher.
-- Apply AFTER V001-V026, as the migration owner. The scope is the transaction-local app.tenant_id / app.facility_id / app.patient_id that
-- TriageJdbcPersistence installs from the backend-derived Scope (never from request fields). Source-integration only; no hospital or
-- clinical approval implied. The legacy V015/V016 plaintext-metadata tables stay deny-all (no policy, no grant): they are not used.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R035';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_outbox_dispatcher') THEN
  RAISE EXCEPTION 'provision medicuria_outbox_dispatcher before applying R035';
 END IF;
 IF (SELECT bool_or(rolsuper OR rolbypassrls) FROM pg_roles WHERE rolname IN ('medicuria_clinical_runtime','medicuria_outbox_dispatcher')) THEN
  RAISE EXCEPTION 'runtime roles must not be superuser or BYPASSRLS';
 END IF;
END $guard$;

CREATE POLICY m03_case_select ON medicuria_triage_secure_cases_quarantine FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
CREATE POLICY m03_case_insert ON medicuria_triage_secure_cases_quarantine FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND revision=1);
CREATE POLICY m03_case_update ON medicuria_triage_secure_cases_quarantine FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);

CREATE POLICY m03_event_select ON medicuria_triage_secure_events_quarantine FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
CREATE POLICY m03_event_insert ON medicuria_triage_secure_events_quarantine FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);

CREATE POLICY m03_receipt_select ON medicuria_triage_secure_receipts_quarantine FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
CREATE POLICY m03_receipt_insert ON medicuria_triage_secure_receipts_quarantine FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);

CREATE POLICY m03_outbox_select ON medicuria_triage_secure_outbox_quarantine FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
CREATE POLICY m03_outbox_insert ON medicuria_triage_secure_outbox_quarantine FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND published_at IS NULL);

-- Dispatcher: platform function, sees every tenant's pending rows, may only stamp published_at (never content).
CREATE POLICY m03_outbox_dispatcher_select ON medicuria_triage_secure_outbox_quarantine FOR SELECT TO medicuria_outbox_dispatcher USING (true);
CREATE POLICY m03_outbox_dispatcher_publish ON medicuria_triage_secure_outbox_quarantine FOR UPDATE TO medicuria_outbox_dispatcher
 USING (published_at IS NULL) WITH CHECK (published_at IS NOT NULL);

GRANT SELECT,INSERT ON medicuria_triage_secure_cases_quarantine TO medicuria_clinical_runtime;
GRANT UPDATE (revision,encryption_key_id,encrypted_snapshot,state_digest,updated_at,open_work) ON medicuria_triage_secure_cases_quarantine TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON medicuria_triage_secure_events_quarantine, medicuria_triage_secure_receipts_quarantine, medicuria_triage_secure_outbox_quarantine TO medicuria_clinical_runtime;
GRANT SELECT ON medicuria_triage_secure_outbox_quarantine TO medicuria_outbox_dispatcher;
GRANT UPDATE (published_at) ON medicuria_triage_secure_outbox_quarantine TO medicuria_outbox_dispatcher;
COMMIT;
