-- MEDICURIA R062 (runtime-authority overlay) - M08 reconciliation. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V062. The decision is recorded as the acting identity.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R062';
 END IF;
END $guard$;

CREATE POLICY m08_rec_select ON medication_reconciliations FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_rec_insert ON medication_reconciliations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='SUBMITTED' AND prepared_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m08_rec_decide ON medication_reconciliations FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='SUBMITTED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('CONFIRMED','REJECTED') AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_reconciliations TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,decision_reason_code) ON medication_reconciliations TO medicuria_clinical_runtime;

CREATE POLICY m08_recl_select ON medication_reconciliation_lines FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_recl_insert ON medication_reconciliation_lines FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_reconciliation_lines TO medicuria_clinical_runtime;

COMMIT;
