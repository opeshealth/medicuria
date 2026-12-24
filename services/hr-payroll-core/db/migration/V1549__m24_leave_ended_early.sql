-- MEDICURIA M24 V1549: approved leave can be ended early or cancelled, with a reason. Until now a nurse called back early stayed "on leave": the
-- roster refused the shift and the days stayed used.
-- leave_endings is only added to. It keeps the dates and days as they were, so nothing of the approved leave is lost. The leave itself may
-- change only as its ending says: a shorter last day with fewer days, or CANCELLED when no day was taken. First day and person never change.
-- Nobody ends their own leave: that is refused here too and is not a setting.
BEGIN;
CREATE TABLE medicuria_hr.leave_endings(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 leave_request_id uuid NOT NULL, staff_id uuid NOT NULL,
 to_date_before date NOT NULL, days_before numeric(6,2) NOT NULL CHECK(days_before>0),
 last_day date,                                                  -- empty: no day of the leave was taken, the leave is cancelled
 days_after numeric(6,2) NOT NULL CHECK(days_after>=0 AND days_after<=days_before),
 reason varchar(300) NOT NULL CHECK(length(btrim(reason))>0),
 ended_by uuid NOT NULL, ended_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id), UNIQUE(leave_request_id,to_date_before),
 FOREIGN KEY(cell_id,facility_id,leave_request_id) REFERENCES medicuria_hr.leave_requests(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CHECK((last_day IS NULL)=(days_after=0)), CHECK(last_day IS NULL OR last_day<to_date_before));
CREATE INDEX leave_endings_request ON medicuria_hr.leave_endings(cell_id,facility_id,leave_request_id);
CREATE INDEX leave_endings_staff ON medicuria_hr.leave_endings(cell_id,facility_id,staff_id);

ALTER TABLE medicuria_hr.leave_endings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.leave_endings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.leave_endings FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.leave_endings FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_hr.leave_endings TO medicuria_hr_runtime;

CREATE FUNCTION medicuria_hr.guard_leave_ending() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record: the ending of a leave is only added to' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user='medicuria_hr_runtime' AND NEW.ended_by IS DISTINCT FROM medicuria_hr.session_actor() THEN
  RAISE EXCEPTION 'm24_maker_checker: ended_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.id=NEW.leave_request_id AND l.staff_id=NEW.staff_id AND l.status='APPROVED'
    AND l.to_date=NEW.to_date_before AND l.days=NEW.days_before AND (NEW.last_day IS NULL OR NEW.last_day>=l.from_date)) THEN
  RAISE EXCEPTION 'm24_invalid_ending: the ending does not fit the approved leave' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER leave_endings_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.leave_endings
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_leave_ending();
CREATE TRIGGER leave_endings_not_own BEFORE INSERT ON medicuria_hr.leave_endings
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('ended_by');

-- As in V001, plus the one way an approved leave may change: exactly as an ending recorded for it says.
CREATE OR REPLACE FUNCTION medicuria_hr.protect_leave() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='UPDATE' AND OLD.status='APPROVED' AND NEW.staff_id=OLD.staff_id AND NEW.from_date=OLD.from_date AND EXISTS(
   SELECT 1 FROM medicuria_hr.leave_endings e WHERE e.leave_request_id=OLD.id AND e.to_date_before=OLD.to_date AND e.days_before=OLD.days AND (
    (e.last_day IS NULL AND NEW.status='CANCELLED' AND NEW.to_date=OLD.to_date AND NEW.days=OLD.days)
    OR (NEW.status='APPROVED' AND NEW.to_date=e.last_day AND NEW.days=e.days_after)))
 THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' OR (OLD.status IN ('APPROVED','REJECTED') AND NEW.status IS DISTINCT FROM OLD.status)
    OR NEW.days IS DISTINCT FROM OLD.days OR NEW.from_date IS DISTINCT FROM OLD.from_date OR NEW.to_date IS DISTINCT FROM OLD.to_date OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
 THEN RAISE EXCEPTION 'm24_immutable_record: decided leave records are immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
