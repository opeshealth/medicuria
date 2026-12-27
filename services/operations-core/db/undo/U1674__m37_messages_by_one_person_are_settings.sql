-- MEDICURIA U1674 (operations-core) - takes V1674 back. Run by a person, never by the migrator, before U1670, and only after the earlier operations-core runs again.
-- It stops when one person did both steps on a row: the earlier rules refuse such a row. Afterwards both steps always need another person.
-- The word M37_DECIDED_WITHOUT_SECOND_PERSON stays allowed in the audit list: audit records are never removed. Lost: the stamps.
-- The migrator's list (medicuria_migrator.applied) still names V1674 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_operations.notification_role_routes,medicuria_operations.notification_templates IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.notification_role_routes WHERE approved_by=proposed_by) OR EXISTS(SELECT 1 FROM medicuria_operations.notification_templates WHERE activated_by=created_by)
  THEN RAISE EXCEPTION 'one person did both steps: keep V1674'; END IF;
END $u$;
DROP TRIGGER m37_route_one_person_audited ON medicuria_operations.notification_role_routes;
DROP TRIGGER m37_template_one_person_audited ON medicuria_operations.notification_templates;
DROP FUNCTION medicuria_operations.m37_one_person_audited();
DROP TRIGGER a_notification_role_routes_person_rule ON medicuria_operations.notification_role_routes;
DROP FUNCTION medicuria_operations.m37_route_person_rule();
ALTER TABLE medicuria_operations.notification_role_routes DROP CONSTRAINT m37_route_other_person;
ALTER TABLE medicuria_operations.notification_role_routes ADD CHECK(approved_by IS NULL OR approved_by<>proposed_by),DROP COLUMN single_person_allowed;
-- The function as V1670 wrote it.
CREATE OR REPLACE FUNCTION medicuria_operations.notification_template_other_person() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.created_by IS DISTINCT FROM (CASE WHEN TG_OP='UPDATE' THEN OLD.created_by ELSE NEW.created_by END) THEN
  RAISE EXCEPTION 'the author of a message text is never changed' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.active AND NEW.template_ref<>'staff-message' AND current_user='medicuria_operations_runtime' THEN
   RAISE EXCEPTION 'maker_checker_required' USING ERRCODE='23514'; END IF;
 ELSIF NEW.active AND NOT OLD.active AND (NEW.activated_by IS NULL OR NEW.activated_by=NEW.created_by) THEN
  RAISE EXCEPTION 'maker_checker_required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.notification_templates DROP COLUMN single_person_allowed;
COMMIT;
