-- M24 V1569 (additive): the open work of a person who leaves (launch test, 28 December 2026).
-- The clinical service counts what the person still holds (notes to sign, results to read, patients under their care, tasks, handovers ...). Human
-- Resources cannot read another service's tables, so the person who closes the leaving reads those counts on the Leaving page and records here what
-- was read and who takes the work over:
--  * leaving_open_work: one row each time the list is recorded: the counts as read, how many of them stand between a patient and their care
--    (blocking), the named successor (a member of staff, never the person who leaves) and a note. Rows are only added; the newest counts.
--  * leaving_cases.open_work_rule: the hospital's rule leaving_open_work_rule (WARN, the default, or BLOCK), stamped by the database when the case is
--    completed. BLOCK: the case is completed only when the newest list shows no blocking work, or names a successor; a case with no list is refused.
--    WARN: the case is completed, and its audit record carries the list (or says that none was read).
-- The counts come from the browser of the person who closes the case, read with their own right at the clinical service: this table records what they
-- saw and when. It is not a second reading by this service.
-- Apply before the HR service of the same release; the earlier service ignores the table and the column, and its completions are stamped too. Undo: U1569.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.leaving_cases ADD COLUMN open_work_rule varchar(5) CHECK(open_work_rule IS NULL OR open_work_rule IN ('WARN','BLOCK'));
COMMENT ON COLUMN medicuria_hr.leaving_cases.open_work_rule IS 'Setting leaving_open_work_rule when the case was completed; NULL for a case that is open or was completed before V1569';

CREATE TABLE medicuria_hr.leaving_open_work(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 groups jsonb NOT NULL CHECK(jsonb_typeof(groups)='array' AND jsonb_array_length(groups) BETWEEN 1 AND 30),
 blocking int NOT NULL CHECK(blocking BETWEEN 0 AND 1000000),
 successor_staff_id uuid, note varchar(500) CHECK(note IS NULL OR length(btrim(note))>=5),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_hr.leaving_cases(cell_id,facility_id,id),
 FOREIGN KEY(successor_staff_id) REFERENCES medicuria_hr.staff(id));
CREATE INDEX leaving_open_work_case ON medicuria_hr.leaving_open_work(cell_id,facility_id,case_id,recorded_at DESC);
CREATE INDEX leaving_open_work_successor ON medicuria_hr.leaving_open_work(successor_staff_id) WHERE successor_staff_id IS NOT NULL;

CREATE FUNCTION medicuria_hr.leaving_guard_open_work() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE c medicuria_hr.leaving_cases;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record: the recorded open work is only added to' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 SELECT * INTO c FROM medicuria_hr.leaving_cases WHERE id=NEW.case_id;
 IF NOT FOUND OR medicuria_hr.leaving_is_own(c.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody acts on their own leaving' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.recorded_by IS DISTINCT FROM medicuria_hr.session_actor() THEN RAISE EXCEPTION 'm24_maker_checker: recorded_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF c.status NOT IN ('REQUESTED','APPROVED') THEN RAISE EXCEPTION 'm24_invalid_transition: the case is finished' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.successor_staff_id=c.staff_id THEN RAISE EXCEPTION 'm24_leaving_successor: the person who leaves cannot take their own work over' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_guard_open_work() FROM PUBLIC;
CREATE TRIGGER leaving_open_work_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.leaving_open_work FOR EACH ROW EXECUTE FUNCTION medicuria_hr.leaving_guard_open_work();

-- Runs after leaving_cases_guard (name order). The rule is the database's reading of the setting, never what the service sent.
CREATE FUNCTION medicuria_hr.leaving_open_work_rule() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE rule text; last medicuria_hr.leaving_open_work;
BEGIN
 IF NEW.status<>'COMPLETED' OR OLD.status='COMPLETED' THEN
  NEW.open_work_rule := OLD.open_work_rule;
  RETURN NEW;
 END IF;
 SELECT btrim(f.value::text,'"') INTO rule FROM medicuria_hr.facility_settings f WHERE f.setting_key='leaving_open_work_rule';
 NEW.open_work_rule := CASE WHEN rule='BLOCK' THEN 'BLOCK' ELSE 'WARN' END;
 IF NEW.open_work_rule='BLOCK' THEN
  SELECT * INTO last FROM medicuria_hr.leaving_open_work w WHERE w.case_id=NEW.id ORDER BY w.recorded_at DESC,w.id LIMIT 1;
  IF NOT FOUND OR (last.blocking>0 AND last.successor_staff_id IS NULL) THEN
   RAISE EXCEPTION 'm24_leaving_open_work: open clinical work remains and no successor is named' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_open_work_rule() FROM PUBLIC;
CREATE TRIGGER leaving_cases_open_work BEFORE UPDATE ON medicuria_hr.leaving_cases FOR EACH ROW EXECUTE FUNCTION medicuria_hr.leaving_open_work_rule();

ALTER TABLE medicuria_hr.leaving_open_work ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.leaving_open_work FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.leaving_open_work FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.leaving_open_work FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_hr.leaving_open_work TO medicuria_hr_runtime;
-- The cell write fence (M39) covers the new table like every other of this database.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
