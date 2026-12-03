-- MEDICURIA R031 (runtime-authority overlay) - M01 governed attribute codes, encrypted patient attributes, search audit. Scope comes from the bound transaction only.
-- Source-integration only; no identifier system, issuer, retention or display decision is implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R031';
 END IF;
END $guard$;
CREATE POLICY m01_codes_select ON patient_attribute_codes FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_codes_insert ON patient_attribute_codes FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_codes_decide ON patient_attribute_codes FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('PROPOSED','ACTIVE'))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('ACTIVE','REJECTED','RETIRED'));
CREATE POLICY m01_attrs_select ON patient_identity_attributes FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_attrs_insert ON patient_identity_attributes FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='ACTIVE' AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_attrs_retire ON patient_identity_attributes FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_attr_events_select ON patient_attribute_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_attr_events_insert ON patient_attribute_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_search_audit_select ON patient_search_audit FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_search_audit_insert ON patient_search_audit FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_attribute_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient_attribute' AND event_type IN ('patient.attribute.added','patient.attribute.retired') AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON patient_attribute_codes, patient_identity_attributes, patient_attribute_events, patient_search_audit TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,decision_reason,decide_command,retired_by,retired_at,retire_reason,retire_command) ON patient_attribute_codes TO medicuria_clinical_runtime;
GRANT UPDATE (status,retired_by,retired_at,retire_reason) ON patient_identity_attributes TO medicuria_clinical_runtime;
COMMIT;
