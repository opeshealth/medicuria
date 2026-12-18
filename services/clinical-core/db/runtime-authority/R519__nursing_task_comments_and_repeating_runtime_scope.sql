-- MEDICURIA R519 (runtime-authority overlay) - nursing task comments and repeating tasks (V519):
-- no new grants are needed (R084/R496 table grants on nursing_tasks and nursing_task_events already
-- cover the new columns). This overlay exists so the runtime bundle applies V519 and R519 as a pair.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R519';
 END IF;
END $guard$;
COMMIT;
