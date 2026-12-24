-- MEDICURIA R1453 (runtime-authority overlay) - M05: the database itself refuses the reading of the hospital director while the rule is closed (V1453).
-- A reading is released only when its audit line is saved in the same transaction (R499); this line is saved only while note.director_reads is on.
-- Only this kind of reading is limited; every other reading is as before. No new grant. Safe to apply again.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1453';
 END IF;
END $guard$;
DROP POLICY IF EXISTS clinical_read_audit_director ON public.clinical_read_audit;
CREATE POLICY clinical_read_audit_director ON public.clinical_read_audit AS RESTRICTIVE FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (CASE WHEN operation='note:director_read' THEN clinical_workflow_rule_on(tenant_id,facility_id,'note.director_reads') ELSE true END);
COMMIT;
