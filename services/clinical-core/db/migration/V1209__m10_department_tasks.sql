-- MEDICURIA V1209 - M10: tasks for every hospital department (owner request, 22 December 2026).
--
-- Extends nursing_tasks (V082, V496) with a third kind of task, next to a patient's task and a ward's task: a DEPARTMENT task.
--  * department_id is the department of the HR service (M24). HR is another database, so there is no foreign key; the service asks HR who
--    leads the department and who belongs to it before every write (GET /api/v1/hr/department-leads) and refuses when HR cannot answer.
--  * assigned_staff_id is the HR staff id of the person who holds it, so a screen can show the name from the HR list of the department.
--  * It never has a patient, stay, ward, care plan or handover, and is never critical or independently verified. The rules of patient and ward
--    tasks are unchanged: they still need a governed policy, and a published shift to be assigned and to record an outcome.
--  * A department task needs neither: there is no clinical policy for "count the gloves", and it may be given for next week.
-- What the database repeats: no patient data on it, the department is never changed, only its holder starts or finishes it. Whether somebody is
-- head is known to HR only and is checked by the service.
-- Additive: no row changes. No new table, so the M39 write fence and row-level security (forced since V082) already cover it.
-- R1209 lets the runtime role write assigned_staff_id and stop a repeating series.
-- Rollback: possible while no department task exists (drop the columns and trigger, restore the replaced checks).
BEGIN;

ALTER TABLE nursing_tasks ADD COLUMN department_id uuid;
ALTER TABLE nursing_tasks ADD COLUMN assigned_staff_id uuid;
ALTER TABLE nursing_tasks ALTER COLUMN policy_id DROP NOT NULL;
ALTER TABLE nursing_tasks ALTER COLUMN policy_version DROP NOT NULL;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_policy_check
 CHECK ((policy_id IS NULL) = (policy_version IS NULL) AND (policy_id IS NULL) = (department_id IS NOT NULL));

ALTER TABLE nursing_tasks DROP CONSTRAINT nursing_tasks_subject_check;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_subject_check CHECK (
 (patient_id IS NULL) = (encounter_id IS NULL)
 AND ((department_id IS NULL AND (patient_id IS NOT NULL OR ward_id IS NOT NULL))
   OR (department_id IS NOT NULL AND patient_id IS NULL AND ward_id IS NULL AND care_plan_id IS NULL AND handover_id IS NULL
       AND NOT is_critical AND NOT requires_verification)));
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_department_holder_check CHECK (
 CASE WHEN department_id IS NULL THEN assigned_staff_id IS NULL ELSE (assigned_to IS NULL) = (assigned_staff_id IS NULL) END);

-- The two unnamed V082 checks that ask for a shift now ask for it on patient and ward tasks only.
DO $drop$
DECLARE c text; n integer := 0;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'nursing_tasks'::regclass AND contype = 'c'
   AND (pg_get_constraintdef(oid) LIKE '%assignment_shift_id%' OR pg_get_constraintdef(oid) LIKE '%outcome_shift_id%') LOOP
  EXECUTE format('ALTER TABLE nursing_tasks DROP CONSTRAINT %I', c);
  n := n + 1;
 END LOOP;
 IF n <> 2 THEN RAISE EXCEPTION 'V1209 expected the two V082 shift checks on nursing_tasks, found %', n; END IF;
END
$drop$;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_assignment_check CHECK (
 assigned_to IS NULL OR (assigned_by IS NOT NULL AND assigned_at IS NOT NULL AND (assignment_shift_id IS NOT NULL OR department_id IS NOT NULL)));
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_outcome_check CHECK (
 (status IN ('PERFORMED','REVIEWED','NOT_DONE')) = (outcome_by IS NOT NULL AND outcome_at IS NOT NULL AND (outcome_shift_id IS NOT NULL OR department_id IS NOT NULL)));

-- Next to nursing_tasks_guard, which still applies to every task (nothing deleted, definition fixed, version, order of the steps).
CREATE FUNCTION nursing_tasks_department_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE actor uuid := NULLIF(current_setting('app.actor_id', true), '')::uuid;
BEGIN
 IF NEW.department_id IS DISTINCT FROM OLD.department_id THEN
  RAISE EXCEPTION 'the department of a task is never changed' USING ERRCODE = '23514';
 END IF;
 IF NEW.department_id IS NULL OR actor IS NULL THEN RETURN NEW; END IF;
 -- only the person who holds the task starts it or records that it is done
 IF (NEW.accepted_by IS NOT NULL AND NEW.accepted_by IS DISTINCT FROM OLD.accepted_by AND NEW.accepted_by <> actor)
    OR (NEW.outcome_by IS NOT NULL AND NEW.outcome_by IS DISTINCT FROM OLD.outcome_by AND NEW.outcome_by <> actor) THEN
  RAISE EXCEPTION 'only the person who holds a department task starts or finishes it' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION nursing_tasks_department_guard() FROM PUBLIC;
CREATE TRIGGER nursing_tasks_department_guard BEFORE UPDATE ON nursing_tasks FOR EACH ROW EXECUTE FUNCTION nursing_tasks_department_guard();

-- The two lists: a department's tasks, and the ones a person holds (nursing_tasks_assignee_idx of V082 already serves the second).
CREATE INDEX nursing_tasks_department_idx ON nursing_tasks(tenant_id, facility_id, department_id, due_at, task_id) WHERE department_id IS NOT NULL;

COMMIT;
