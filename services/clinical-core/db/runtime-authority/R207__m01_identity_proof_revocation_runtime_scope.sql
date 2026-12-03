-- MEDICURIA R207 (runtime-authority overlay) - M01 identity proof revocation. Apply after V207, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R207';
 END IF;
END $guard$;
CREATE POLICY m01_proofrev_select ON patient_identity_proof_revocations FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_proofrev_insert ON patient_identity_proof_revocations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND revoked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_proofrev_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient' AND event_type='patient.identity.proofs_revoked' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON patient_identity_proof_revocations TO medicuria_clinical_runtime;
COMMIT;
