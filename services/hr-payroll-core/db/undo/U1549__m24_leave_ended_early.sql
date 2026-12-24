-- Undo of V1549. Put the earlier service back first. Refuses while a leave was ended: that history is not thrown away.
BEGIN;
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.leave_endings) THEN RAISE EXCEPTION 'leave_endings holds records: keep V1549'; END IF;
END $c$;
CREATE OR REPLACE FUNCTION medicuria_hr.protect_leave() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR (OLD.status IN ('APPROVED','REJECTED') AND NEW.status IS DISTINCT FROM OLD.status)
    OR NEW.days IS DISTINCT FROM OLD.days OR NEW.from_date IS DISTINCT FROM OLD.from_date OR NEW.to_date IS DISTINCT FROM OLD.to_date OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
 THEN RAISE EXCEPTION 'm24_immutable_record: decided leave records are immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
DROP TABLE medicuria_hr.leave_endings;
DROP FUNCTION medicuria_hr.guard_leave_ending();
COMMIT;
