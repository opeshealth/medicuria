-- MEDICURIA R1209 (runtime-authority overlay) - M10 department tasks (V1209). Column grants for medicuria_clinical_runtime.
-- Reading and adding tasks (R082), accepting (R496), the outbox events used (R082, R496, R600) and the ledger are already granted; the
-- policies keep every row inside the caller's own tenant and facility. department_id is written once, on insert, and gets no update grant.
-- repeat_stopped: V519 added the column and R519 assumed a table-wide UPDATE grant, but R082 grants UPDATE column by column, so the runtime role
-- could not stop a series. It is granted here because department tasks repeat too.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1209';
 END IF;
END $guard$;
GRANT UPDATE (assigned_staff_id,repeat_stopped) ON nursing_tasks TO medicuria_clinical_runtime;
COMMIT;
