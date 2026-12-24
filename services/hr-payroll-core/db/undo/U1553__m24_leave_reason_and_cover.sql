-- Undo of V1553. Put the earlier service back first. Refuses while a request holds a reason or a cover: nothing is thrown away.
BEGIN;
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.leave_requests WHERE reason IS NOT NULL OR cover_staff_id IS NOT NULL) THEN RAISE EXCEPTION 'leave requests hold reasons: keep V1553'; END IF;
END $c$;
ALTER TABLE medicuria_hr.leave_requests DROP COLUMN cover_staff_id, DROP COLUMN reason;
COMMIT;
