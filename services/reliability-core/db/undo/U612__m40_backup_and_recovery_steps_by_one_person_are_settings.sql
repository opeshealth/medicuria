-- MEDICURIA U612 (reliability-core) - takes V612 back. Run by a person, never by the migrator, and only after the earlier reliability-core runs again.
-- It stops when one person did both steps on a row: the earlier checks refuse such a row. Lost: the stamps and who asked to switch a rule off.
-- The migrator's list (medicuria_migrator.applied) still names V612 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_reliability.backups,medicuria_reliability.restore_requests,medicuria_reliability.recoveries,medicuria_reliability.facility_settings IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_reliability.backups WHERE verified_by=recorded_by) OR EXISTS(SELECT 1 FROM medicuria_reliability.restore_requests WHERE approved_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_reliability.recoveries WHERE authorized_by=planned_by OR reopen_approved_by IN (planned_by,authorized_by)) THEN RAISE EXCEPTION 'one person did both steps: keep V612'; END IF;
END $u$;
DROP TRIGGER facility_settings_off_needs_two ON medicuria_reliability.facility_settings;
DROP FUNCTION medicuria_reliability.switching_off_needs_two();
DROP TABLE medicuria_reliability.second_person_off_requests;
DROP FUNCTION medicuria_reliability.keep_off_request();
DROP TRIGGER a_backups_second_person ON medicuria_reliability.backups;
DROP TRIGGER a_restore_requests_second_person ON medicuria_reliability.restore_requests;
DROP TRIGGER a_recoveries_start_second_person ON medicuria_reliability.recoveries;
DROP TRIGGER a_recoveries_reopen_second_person ON medicuria_reliability.recoveries;
CREATE OR REPLACE FUNCTION medicuria_reliability.protect_backup() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'RECORDED' OR to_jsonb(NEW)-'status'-'verified_by'-'version' IS DISTINCT FROM to_jsonb(OLD)-'status'-'verified_by'-'version'
 THEN RAISE EXCEPTION 'm40_immutable_record: backup facts' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status='VERIFIED' AND (SELECT count(*) FROM medicuria_reliability.backup_verifications v WHERE v.backup_id=NEW.id AND v.result='PASS')<>5
 THEN RAISE EXCEPTION 'm40_not_verified: five passing checks are required' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
ALTER TABLE medicuria_reliability.backups DROP CONSTRAINT verifier_independent,ADD CONSTRAINT verifier_independent CHECK(verified_by IS NULL OR verified_by<>recorded_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_reliability.restore_requests DROP CONSTRAINT restore_approver_independent,ADD CONSTRAINT restore_approver_independent CHECK(approved_by IS NULL OR approved_by<>requested_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_reliability.recoveries DROP CONSTRAINT reopener_not_authorizer,DROP CONSTRAINT authorizer_independent,DROP CONSTRAINT reopener_independent,
 ADD CONSTRAINT authorizer_independent CHECK(authorized_by IS NULL OR authorized_by<>planned_by),
 ADD CONSTRAINT reopener_independent CHECK(reopen_approved_by IS NULL OR reopen_approved_by<>planned_by),
 DROP COLUMN authorized_alone_allowed,DROP COLUMN reopened_alone_allowed;
DROP FUNCTION medicuria_reliability.second_person_stamp();
COMMIT;
