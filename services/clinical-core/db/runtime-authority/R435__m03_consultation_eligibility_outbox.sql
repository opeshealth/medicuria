-- MEDICURIA R435 (runtime-authority overlay) - held consultation requests are references-only clinical_outbox events that the
-- eligibility relay re-checks. Insert only, own facility scope, this aggregate and event only. Apply AFTER V421/R421 and R006. No schema change.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R435';
 END IF;
END $guard$;
CREATE POLICY consultation_eligibility_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='consultation_intent' AND event_type='consultation.eligibility.held');
GRANT INSERT ON clinical_outbox TO medicuria_clinical_runtime;
COMMIT;
