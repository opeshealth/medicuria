-- MEDICURIA R450 (runtime-authority overlay) - the clinical runtime appends M04 to M26 context events (via the bed_assignments trigger, V450) in its own
-- facility scope and cannot read, change or delete them afterwards. The delivery login's privileges are commissioned separately
-- (deploy/production/commissioning/m04_nutrition_context_delivery.sql). Apply AFTER V450, R004 and R142.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R450';
 END IF;
END $guard$;
CREATE POLICY m04_nutrition_context_insert ON public.m04_nutrition_context_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT INSERT (tenant_id,facility_id,patient_id,reason,assignment_id,patient_label,ward_code,bed_code,admitted)
 ON public.m04_nutrition_context_events TO medicuria_clinical_runtime;
-- Same scope rule as the allergy receipts (R142): only the facility the login is bound to.
CREATE POLICY assigned_hospital ON m07_nutrition_delivery.context_receipts USING(EXISTS(
 SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
 AND b.tenant_id=context_receipts.tenant_id AND b.facility_id=context_receipts.facility_id))
 WITH CHECK(EXISTS(SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
 AND b.tenant_id=context_receipts.tenant_id AND b.facility_id=context_receipts.facility_id));
COMMIT;
