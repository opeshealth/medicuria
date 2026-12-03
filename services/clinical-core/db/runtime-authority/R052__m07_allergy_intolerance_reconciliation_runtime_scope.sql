-- MEDICURIA R052 (runtime-authority overlay) - M07 allergies, intolerances and reconciliation: scoped policies and least-privilege grants. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V001-V053 and R051. Versions, assessments and reconciliation lines are INSERT-only; the head row and the reconciliation decision are the only UPDATEs.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R052';
 END IF;
END $guard$;

CREATE POLICY m07_head_select ON allergy_list_state FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m07_head_insert ON allergy_list_state FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m07_head_update ON allergy_list_state FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON allergy_list_state TO medicuria_clinical_runtime;
GRANT UPDATE (list_version,assessment_state,assessment_id,updated_at) ON allergy_list_state TO medicuria_clinical_runtime;

CREATE POLICY m07_assess_select ON allergy_assessments FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m07_assess_insert ON allergy_assessments FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON allergy_assessments TO medicuria_clinical_runtime;

CREATE POLICY m07_versions_select ON allergy_intolerance_versions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m07_versions_insert ON allergy_intolerance_versions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON allergy_intolerance_versions TO medicuria_clinical_runtime;

CREATE POLICY m07_recon_select ON allergy_reconciliations FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m07_recon_insert ON allergy_reconciliations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='SUBMITTED' AND prepared_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
-- The decision is recorded as the acting identity: a caller cannot write somebody else's name into decided_by.
CREATE POLICY m07_recon_decide ON allergy_reconciliations FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='SUBMITTED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('CONFIRMED','REJECTED','CANCELLED') AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON allergy_reconciliations TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,decision_command_id,decision_reason_code,applied_list_version) ON allergy_reconciliations TO medicuria_clinical_runtime;

CREATE POLICY m07_lines_select ON allergy_reconciliation_lines FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m07_lines_insert ON allergy_reconciliation_lines FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON allergy_reconciliation_lines TO medicuria_clinical_runtime;

CREATE POLICY m07_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='allergy_list' AND event_type='allergy.list_changed' AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
