-- MEDICURIA R003 (runtime-authority overlay, NOT a schema migration) - M01 identity lifecycle: demographic update/correction lineage,
-- identity verification, maker-checker merge governance. Apply AFTER V001-V023 and R001, as the migration owner, only where the
-- restricted runtime role medicuria_clinical_runtime exists (non-owner, NOBYPASSRLS). Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R003';
 END IF;
END $guard$;

-- patient_master_index: status/revision updates inside scope; the V023 trigger enforces which transitions are legal.
CREATE POLICY m01_identity_update ON patient_master_index FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND home_facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND home_facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_demographics_update ON patient_registration_demographics FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);

-- Append-only lineage and events: SELECT + INSERT only.
CREATE POLICY m01_history_select ON patient_demographic_history FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_history_insert ON patient_demographic_history FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND superseded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_events_select ON patient_identity_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_events_insert ON patient_identity_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);

-- Merge requests: insert as PENDING by the requester; one decision update by a different person (also enforced by CHECK and the app).
CREATE POLICY m01_merge_select ON patient_merge_requests FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_merge_insert ON patient_merge_requests FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='PENDING' AND requested_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_merge_decide ON patient_merge_requests FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PENDING')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('APPROVED','REJECTED') AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);

-- Lifecycle outbox events (the R001 policy only allows the provisional-registration event).
CREATE POLICY m01_lifecycle_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient' AND event_type IN ('patient.demographics.updated','patient.demographics.corrected','patient.identity.verified','patient.merge.requested','patient.merged','patient.merge.rejected')
  AND delivered_at IS NULL AND delivery_attempts=0);

GRANT SELECT,INSERT ON patient_demographic_history, patient_identity_events TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON patient_merge_requests TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,decision_reason) ON patient_merge_requests TO medicuria_clinical_runtime;
GRANT UPDATE (identity_status,merged_into_patient_id,revision) ON patient_master_index TO medicuria_clinical_runtime;
GRANT UPDATE (legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at) ON patient_registration_demographics TO medicuria_clinical_runtime;
COMMIT;
