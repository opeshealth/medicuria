-- MEDICURIA R1446 (runtime-authority overlay) - decisions about work still open when a stay ends (V1446). Apply after V1446 and R051 (the audit row).
-- Colleagues of the facility read them; a row is written in the name of the signed-in person, and only the owner's answer can be filled in. No outbox event.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1446';
 END IF;
END $guard$;
DROP POLICY IF EXISTS stay_open_work_select ON stay_open_work_decisions;
DROP POLICY IF EXISTS stay_open_work_insert ON stay_open_work_decisions;
DROP POLICY IF EXISTS stay_open_work_update ON stay_open_work_decisions;
CREATE POLICY stay_open_work_select ON stay_open_work_decisions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY stay_open_work_insert ON stay_open_work_decisions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY stay_open_work_update ON stay_open_work_decisions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON stay_open_work_decisions TO medicuria_clinical_runtime;
GRANT UPDATE (outcome,outcome_code,outcome_at) ON stay_open_work_decisions TO medicuria_clinical_runtime;
COMMIT;
