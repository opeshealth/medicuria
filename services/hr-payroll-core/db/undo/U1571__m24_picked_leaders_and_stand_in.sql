-- M24 U1571 - takes V1571 back. Run by a person, never by the migrator, together with the return to the earlier HR service.
-- It stops while somebody was ever named as stand-in, or a decision was taken by one: those rows say who decided for the director, and would be lost.
-- The setting staff_change_approvers stays in the settings table; the earlier service does not read it and decides by the right m24:staff_approve.
-- The migrator's list still names V1571 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='15s';
DO $c$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.director_stand_ins) THEN RAISE EXCEPTION 'U1571: stand-ins of the director are recorded; keep them elsewhere by hand first'; END IF;
END $c$;
DROP TRIGGER IF EXISTS z_decided_as ON medicuria_hr.staff_changes;
DROP TRIGGER IF EXISTS z_decided_as ON medicuria_hr.staff_removal_requests;
DROP TRIGGER IF EXISTS z_decided_as ON medicuria_hr.staff_self_requests;
DROP TRIGGER IF EXISTS z_decided_as ON medicuria_hr.onboarding_checklists;
DROP TRIGGER IF EXISTS z_decided_as ON medicuria_hr.leave_requests;
DROP TRIGGER IF EXISTS z_decider ON medicuria_hr.leaving_cases;
DROP TRIGGER IF EXISTS z_decider ON medicuria_hr.leave_endings;
DROP TRIGGER IF EXISTS picked_leaders ON medicuria_hr.facility_settings;
DROP FUNCTION IF EXISTS medicuria_hr.picked_leaders_guard();
DROP FUNCTION IF EXISTS medicuria_hr.stamp_decided_as();
DROP FUNCTION IF EXISTS medicuria_hr.require_decider();
ALTER TABLE medicuria_hr.staff_changes DROP COLUMN IF EXISTS decided_as;
ALTER TABLE medicuria_hr.staff_removal_requests DROP COLUMN IF EXISTS decided_as;
ALTER TABLE medicuria_hr.staff_self_requests DROP COLUMN IF EXISTS decided_as;
ALTER TABLE medicuria_hr.onboarding_checklists DROP COLUMN IF EXISTS decided_as;
ALTER TABLE medicuria_hr.leave_requests DROP COLUMN IF EXISTS decided_as;
DROP FUNCTION IF EXISTS medicuria_hr.staff_change_capacity();
DROP FUNCTION IF EXISTS medicuria_hr.leave_capacity(uuid);
DROP FUNCTION IF EXISTS medicuria_hr.stands_in_for_director(text);
DROP TABLE IF EXISTS medicuria_hr.director_stand_ins;
DROP FUNCTION IF EXISTS medicuria_hr.stand_in_guard();
DROP FUNCTION IF EXISTS medicuria_hr.session_holds(text,text);
COMMIT;
