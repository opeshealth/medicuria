-- M24 U1570 - takes V1570 back. Run by a person, never by the migrator, after the earlier HR service runs again.
-- It stops while a staff record is REMOVED, or while a CLOSE order of a removed record exists: the earlier service does not know either, and
-- a removed record would come back into every list. Decide by hand what becomes of those records first.
-- The migrator's list still names V1570 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='15s';
DO $c$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.staff WHERE status='REMOVED') THEN RAISE EXCEPTION 'U1570: removed staff records exist; decide by hand what becomes of them first'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_hr.staff_access_orders WHERE action='CLOSE') THEN RAISE EXCEPTION 'U1570: CLOSE orders of removed records exist'; END IF;
END $c$;
ALTER TABLE medicuria_hr.staff_access_orders DROP CONSTRAINT IF EXISTS staff_access_orders_change_or_close;
ALTER TABLE medicuria_hr.staff_access_orders DROP CONSTRAINT staff_access_orders_action_check;
ALTER TABLE medicuria_hr.staff_access_orders ADD CONSTRAINT staff_access_orders_action_check CHECK(action IN ('SUSPEND','REOPEN'));
ALTER TABLE medicuria_hr.staff_access_orders ALTER COLUMN change_id SET NOT NULL;
DROP POLICY IF EXISTS hr_removed_staff ON medicuria_hr.staff;
DROP TRIGGER IF EXISTS staff_removal_guard ON medicuria_hr.staff;
DROP FUNCTION IF EXISTS medicuria_hr.staff_removal_guard();
DROP TABLE IF EXISTS medicuria_hr.staff_removal_requests;
DROP FUNCTION IF EXISTS medicuria_hr.staff_removal_request_guard();
DROP FUNCTION IF EXISTS medicuria_hr.staff_recorded_work(uuid);
ALTER TABLE medicuria_hr.staff DROP CONSTRAINT IF EXISTS staff_removed_whole;
ALTER TABLE medicuria_hr.staff DROP COLUMN IF EXISTS removal_reason, DROP COLUMN IF EXISTS removed_by, DROP COLUMN IF EXISTS removed_at;
ALTER TABLE medicuria_hr.staff DROP CONSTRAINT staff_status_check;
ALTER TABLE medicuria_hr.staff ADD CONSTRAINT staff_status_check CHECK(status IN ('ONBOARDING','ACTIVE','SUSPENDED','TERMINATED'));
COMMIT;
