-- MEDICURIA U611 (reliability-core) - takes V611 back. Run by a person, never by the migrator, and only after the earlier reliability-core runs again.
-- It stops when one person did both steps on a row: the earlier check refuses such a row.
-- Afterwards another person is always needed again, as V001 and V002 ask. Lost: the stamps; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V611 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_reliability.incidents,medicuria_reliability.backup_policies IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_reliability.incidents WHERE verified_by=owner_id) THEN RAISE EXCEPTION 'one person confirmed an own incident: keep V611'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_reliability.backup_policies WHERE approved_by=created_by) THEN RAISE EXCEPTION 'one person approved own objectives: keep V611'; END IF;
END $u$;
DROP TRIGGER a_incidents_person_rule ON medicuria_reliability.incidents;
DROP TRIGGER a_backup_policies_person_rule ON medicuria_reliability.backup_policies;
CREATE OR REPLACE FUNCTION medicuria_reliability.protect_backup_policy() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR NEW.version<>OLD.version+1
    OR to_jsonb(NEW)-'status'-'approved_by'-'retired_by'-'version'-'updated_at' IS DISTINCT FROM to_jsonb(OLD)-'status'-'approved_by'-'retired_by'-'version'-'updated_at'
    OR NOT ((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='RETIRED'))
    OR (OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by)
 THEN RAISE EXCEPTION 'm40_invalid_transition: backup policy' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
ALTER TABLE medicuria_reliability.incidents DROP CONSTRAINT verifier_independent;
ALTER TABLE medicuria_reliability.incidents ADD CONSTRAINT verifier_independent CHECK(verified_by IS NULL OR owner_id IS NULL OR verified_by<>owner_id),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_reliability.backup_policies DROP CONSTRAINT policy_approver_independent;
ALTER TABLE medicuria_reliability.backup_policies ADD CONSTRAINT policy_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_reliability.person_rule();
COMMIT;
