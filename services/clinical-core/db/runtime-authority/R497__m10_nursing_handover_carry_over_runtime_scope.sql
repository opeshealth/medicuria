-- MEDICURIA R497 (runtime-authority overlay) - M10 handover carry-over: the receiving nurse's acknowledgement records which tasks moved to her.
-- GATED BUILD (Issue #71): apply AFTER V001-V497 and R083. Source-integration only; no hospital approval implied.
-- due_dose_ids is written on INSERT (already granted by R083); only transferred_task_ids is added to the decision update.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R497';
 END IF;
END $guard$;
GRANT UPDATE (transferred_task_ids) ON nursing_handovers TO medicuria_clinical_runtime;
COMMIT;
