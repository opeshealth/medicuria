-- MEDICURIA U006 (cell-lifecycle-core) - takes V006 back. Run by a person, never by the migrator, and only after the earlier service runs again.
-- It stops when one person did both steps on a row, or when a setting was ever changed: that record is kept.
-- The migrator's list (medicuria_migrator.applied) still names V006 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_fleet.facility_setting_history) OR EXISTS(SELECT 1 FROM medicuria_fleet.second_person_off_requests) THEN RAISE EXCEPTION 'a setting was changed: keep V006'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_fleet.provisioning_requests WHERE approved_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_fleet.qualifications WHERE completed_by=started_by)
  OR EXISTS(SELECT 1 FROM medicuria_fleet.cell_configs WHERE approved_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_fleet.release_manifests WHERE approved_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_fleet.migrations WHERE switch_approved_by=planned_by) THEN RAISE EXCEPTION 'one person did both steps: keep V006'; END IF;
END $u$;
DROP TRIGGER facility_settings_off_needs_two ON medicuria_fleet.facility_settings;
DROP FUNCTION medicuria_fleet.switching_off_needs_two();
DROP TABLE medicuria_fleet.second_person_off_requests;
DROP FUNCTION medicuria_fleet.keep_off_request();
DROP TRIGGER a_provisioning_requests_second_person ON medicuria_fleet.provisioning_requests;
ALTER TABLE medicuria_fleet.provisioning_requests DROP CONSTRAINT provisioning_checker_independent,ADD CONSTRAINT provisioning_checker_independent CHECK(approved_by IS NULL OR approved_by<>requested_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_qualifications_second_person ON medicuria_fleet.qualifications;
ALTER TABLE medicuria_fleet.qualifications DROP CONSTRAINT qualification_completer_independent,ADD CONSTRAINT qualification_completer_independent CHECK(completed_by IS NULL OR completed_by<>started_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_cell_configs_second_person ON medicuria_fleet.cell_configs;
ALTER TABLE medicuria_fleet.cell_configs DROP CONSTRAINT config_approver_independent,ADD CONSTRAINT config_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_release_manifests_second_person ON medicuria_fleet.release_manifests;
ALTER TABLE medicuria_fleet.release_manifests DROP CONSTRAINT manifest_checker_independent,ADD CONSTRAINT manifest_checker_independent CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_migrations_second_person ON medicuria_fleet.migrations;
ALTER TABLE medicuria_fleet.migrations DROP CONSTRAINT switch_independent,ADD CONSTRAINT switch_independent CHECK(switch_approved_by IS NULL OR switch_approved_by<>planned_by),DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_fleet.second_person_stamp();
DROP TABLE medicuria_fleet.facility_setting_history,medicuria_fleet.facility_settings;
DROP FUNCTION medicuria_fleet.protect_facility_settings();
CREATE OR REPLACE FUNCTION medicuria_fleet.protect_cell_config() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm39_immutable_record: cell configurations are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF to_jsonb(NEW)-'status'-'approved_by'-'approved_at'-'version' IS DISTINCT FROM to_jsonb(OLD)-'status'-'approved_by'-'approved_at'-'version'
 THEN RAISE EXCEPTION 'm39_immutable_record: configuration content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='DRAFT' AND NEW.status IN ('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='SUPERSEDED'))
 THEN RAISE EXCEPTION 'm39_invalid_transition: % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
COMMIT;
