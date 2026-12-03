-- MEDICURIA R172 (runtime-authority overlay) - M01 identity proofs, provisional reasons and reversal reconciliation. Apply after V172, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R172';
 END IF;
END $guard$;
CREATE POLICY m01_provreason_select ON patient_provisional_reasons FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_provreason_insert ON patient_provisional_reasons FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_proof_select ON patient_identity_proofs FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_proof_insert ON patient_identity_proofs FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_proofset_select ON patient_identity_proof_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_proofset_insert ON patient_identity_proof_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_proofset_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='identity_proof_settings' AND aggregate_id=facility_id AND event_type='facility.identity_proof_settings.changed' AND delivered_at IS NULL AND delivery_attempts=0);
CREATE POLICY m01_revitem_select ON patient_reversal_items FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_revitem_insert ON patient_reversal_items FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='OPEN');
CREATE POLICY m01_revitem_update ON patient_reversal_items FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status<>'ASSIGNED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (status='OPEN' OR (status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)
   OR (status='ASSIGNED' AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
CREATE POLICY m01_proof_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient' AND event_type IN ('patient.identity.proof_issued','patient.provisional.reason_recorded',
   'patient.record.attribution_proposed','patient.record.attribution_approved','patient.record.attribution_rejected')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON patient_provisional_reasons, patient_identity_proofs, patient_reversal_items, patient_identity_proof_settings TO medicuria_clinical_runtime;
GRANT UPDATE (status,version,assigned_patient_id,evidence_ref,proposed_by,proposed_at,decided_by,decided_at) ON patient_reversal_items TO medicuria_clinical_runtime;
GRANT UPDATE (approved_impact_digest) ON patient_unmerge_requests TO medicuria_clinical_runtime;
COMMIT;
