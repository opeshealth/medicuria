-- MEDICURIA V504: a member of staff may withdraw their own leave request.
-- A SUBMITTED request may be cancelled at any time. An APPROVED request may be cancelled only before its first day; the service checks the
-- facility day exactly, the database refuses anything that has clearly started (from_date before the database date). Balances are computed
-- from SUBMITTED and APPROVED requests, so a cancelled request returns its days without any separate ledger entry.
-- The approver's decision (decided_by, decided_at, decision_note) is kept; the withdrawal is recorded in its own columns.
BEGIN;
ALTER TABLE medicuria_hr.leave_requests
 ADD COLUMN cancelled_by uuid,
 ADD COLUMN cancelled_at timestamptz,
 ADD COLUMN cancel_reason varchar(300),
 ADD CONSTRAINT leave_cancel_only_when_cancelled CHECK(status='CANCELLED' OR (cancelled_by IS NULL AND cancelled_at IS NULL AND cancel_reason IS NULL));

CREATE OR REPLACE FUNCTION medicuria_hr.protect_leave() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR NEW.days IS DISTINCT FROM OLD.days OR NEW.from_date IS DISTINCT FROM OLD.from_date OR NEW.to_date IS DISTINCT FROM OLD.to_date
    OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
    OR OLD.status IN ('REJECTED','CANCELLED') AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
       OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by OR NEW.cancel_reason IS DISTINCT FROM OLD.cancel_reason)
    OR OLD.status='APPROVED' AND NEW.status IS DISTINCT FROM OLD.status AND (NEW.status<>'CANCELLED' OR OLD.from_date<current_date)
    OR OLD.status='APPROVED' AND (NEW.decided_by IS DISTINCT FROM OLD.decided_by OR NEW.decided_at IS DISTINCT FROM OLD.decided_at OR NEW.decision_note IS DISTINCT FROM OLD.decision_note)
 THEN RAISE EXCEPTION 'm24_immutable_record: decided leave records are immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status='CANCELLED' AND OLD.status<>'CANCELLED' AND (NEW.cancelled_at IS NULL OR NEW.cancelled_by IS NULL) THEN
  RAISE EXCEPTION 'm24_immutable_record: a cancellation records who and when' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status='CANCELLED' AND OLD.status<>'CANCELLED' AND current_user='medicuria_hr_runtime' AND NEW.cancelled_by IS DISTINCT FROM medicuria_hr.session_actor() THEN
  RAISE EXCEPTION 'm24_maker_checker: cancelled_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
COMMIT;
