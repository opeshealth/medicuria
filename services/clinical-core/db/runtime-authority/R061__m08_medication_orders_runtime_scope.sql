-- MEDICURIA R061 (runtime-authority overlay) - M08 orders, versions, assessments, independent checks. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V061 and R051. Versions, assessments and checks are INSERT-only; the head is updated only in the listed columns and the V061 guard decides what is legal.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R061';
 END IF;
END $guard$;

CREATE POLICY m08_ord_select ON medication_orders FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_ord_insert ON medication_orders FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND prescriber_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m08_ord_update ON medication_orders FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_orders TO medicuria_clinical_runtime;
GRANT UPDATE (current_version,status,authorized_by,assessed_post_revision,updated_at) ON medication_orders TO medicuria_clinical_runtime;

CREATE POLICY m08_ver_select ON medication_order_versions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_ver_insert ON medication_order_versions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_order_versions TO medicuria_clinical_runtime;

CREATE POLICY m08_ass_select ON medication_safety_assessments FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_ass_insert ON medication_safety_assessments FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_safety_assessments TO medicuria_clinical_runtime;

CREATE POLICY m08_chk_select ON medication_independent_checks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_chk_insert ON medication_independent_checks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND checked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_independent_checks TO medicuria_clinical_runtime;

CREATE POLICY m08_order_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_order' AND event_type = 'medication.order.changed' AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
