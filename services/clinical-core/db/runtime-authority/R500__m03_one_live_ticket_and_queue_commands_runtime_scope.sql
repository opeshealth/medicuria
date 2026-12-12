-- MEDICURIA R500 (runtime-authority overlay) - queue command receipts and started_by (V500) for medicuria_clinical_runtime. Apply AFTER V500.
-- Scoped to the server-bound tenant and facility. A receipt is written by the acting member of staff, once; there is no UPDATE or DELETE grant.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R500';
 END IF;
END $guard$;
CREATE POLICY consultation_queue_commands_select ON consultation_queue_commands FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_queue_commands_insert ON consultation_queue_commands FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON consultation_queue_commands TO medicuria_clinical_runtime;
GRANT UPDATE (started_by) ON consultation_queue_entries TO medicuria_clinical_runtime;
COMMIT;
