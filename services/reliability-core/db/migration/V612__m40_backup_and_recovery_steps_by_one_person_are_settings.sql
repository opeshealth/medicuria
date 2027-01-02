-- MEDICURIA V612 (M40, additive): the last second-person rules of backups and recovery are settings of the hospital (owner order, 2 January 2027).
-- All four ship 1: another person, as before.
--   backup_check_needs_second_person      a backup is checked by another person than the one who recorded it
--   restore_needs_second_person           a restore is approved by another person than the one who asked
--   recovery_start_needs_second_person    a recovery is authorised by another person than its planner
--   recovery_reopen_needs_second_person   the services are reopened by a person who neither planned nor authorised the recovery
-- The rule in force is stamped on the row at the decision and the checks read the stamp. The five checks of a backup and the six of a recovery stay.
-- New for every rule of this kind, also the two of V611: switching it off takes two people. A rule that is already off stays off.
-- Stored rows are not changed. The earlier service keeps working for the steps; it can no longer switch a rule off by one person. Needs V611. Undo: U612.
BEGIN;
SET LOCAL lock_timeout='10s';
-- The stamp. Arguments: the setting, the column of the person who decides, the column of the stamp. Written at the decision, always from the setting.
CREATE FUNCTION medicuria_reliability.second_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE n jsonb:=to_jsonb(NEW); o jsonb; stamp boolean:=false; who text:=to_jsonb(NEW)->>TG_ARGV[1];
BEGIN
 IF TG_OP='UPDATE' THEN o:=to_jsonb(OLD); stamp:=(o->>TG_ARGV[2])::boolean; END IF;
 IF who IS NOT NULL AND (o IS NULL OR who IS DISTINCT FROM o->>TG_ARGV[1]) THEN
  stamp:=EXISTS(SELECT 1 FROM medicuria_reliability.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id AND f.setting_key=TG_ARGV[0] AND f.value='0'::jsonb);
 END IF;
 RETURN jsonb_populate_record(NEW,jsonb_build_object(TG_ARGV[2],stamp));
END $f$;
REVOKE ALL ON FUNCTION medicuria_reliability.second_person_stamp() FROM PUBLIC;
ALTER TABLE medicuria_reliability.backups ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_reliability.restore_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
-- Two stamps on a recovery: the hospital may change its choice between the two steps.
ALTER TABLE medicuria_reliability.recoveries ADD COLUMN authorized_alone_allowed boolean NOT NULL DEFAULT false,ADD COLUMN reopened_alone_allowed boolean NOT NULL DEFAULT false;
-- Their names run before the guards of the tables (triggers of one kind run in the order of their names).
CREATE TRIGGER a_backups_second_person BEFORE INSERT OR UPDATE ON medicuria_reliability.backups FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.second_person_stamp('backup_check_needs_second_person','verified_by','single_person_allowed');
CREATE TRIGGER a_restore_requests_second_person BEFORE INSERT OR UPDATE ON medicuria_reliability.restore_requests FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.second_person_stamp('restore_needs_second_person','approved_by','single_person_allowed');
CREATE TRIGGER a_recoveries_start_second_person BEFORE INSERT OR UPDATE ON medicuria_reliability.recoveries FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.second_person_stamp('recovery_start_needs_second_person','authorized_by','authorized_alone_allowed');
CREATE TRIGGER a_recoveries_reopen_second_person BEFORE INSERT OR UPDATE ON medicuria_reliability.recoveries FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.second_person_stamp('recovery_reopen_needs_second_person','reopen_approved_by','reopened_alone_allowed');
ALTER TABLE medicuria_reliability.backups DROP CONSTRAINT verifier_independent,
 ADD CONSTRAINT verifier_independent CHECK(verified_by IS NULL OR verified_by<>recorded_by OR single_person_allowed);
ALTER TABLE medicuria_reliability.restore_requests DROP CONSTRAINT restore_approver_independent,
 ADD CONSTRAINT restore_approver_independent CHECK(approved_by IS NULL OR approved_by<>requested_by OR single_person_allowed);
-- That the person who authorised does not reopen was checked by the service only; the database now checks it for every new step.
ALTER TABLE medicuria_reliability.recoveries DROP CONSTRAINT authorizer_independent,DROP CONSTRAINT reopener_independent,
 ADD CONSTRAINT authorizer_independent CHECK(authorized_by IS NULL OR authorized_by<>planned_by OR authorized_alone_allowed),
 ADD CONSTRAINT reopener_independent CHECK(reopen_approved_by IS NULL OR reopen_approved_by<>planned_by OR reopened_alone_allowed),
 ADD CONSTRAINT reopener_not_authorizer CHECK(reopen_approved_by IS NULL OR authorized_by IS NULL OR reopen_approved_by<>authorized_by OR reopened_alone_allowed) NOT VALID;
-- The guard of V001, which now lets the stamp of the trigger above through.
CREATE OR REPLACE FUNCTION medicuria_reliability.protect_backup() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'RECORDED' OR to_jsonb(NEW)-'status'-'verified_by'-'version'-'single_person_allowed' IS DISTINCT FROM to_jsonb(OLD)-'status'-'verified_by'-'version'-'single_person_allowed'
 THEN RAISE EXCEPTION 'm40_immutable_record: backup facts' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status='VERIFIED' AND (SELECT count(*) FROM medicuria_reliability.backup_verifications v WHERE v.backup_id=NEW.id AND v.result='PASS')<>5
 THEN RAISE EXCEPTION 'm40_not_verified: five passing checks are required' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;

-- Switching a second person off takes two people: the first asks, another person sends the same change. Nothing is ever edited or removed here.
CREATE TABLE medicuria_reliability.second_person_off_requests(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '_needs_second_person$'),
 base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key,base_version)
);
CREATE FUNCTION medicuria_reliability.keep_off_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'a request to switch a second person off is permanent' USING ERRCODE='integrity_constraint_violation'; END $t$;
CREATE TRIGGER second_person_off_requests_keep BEFORE UPDATE OR DELETE ON medicuria_reliability.second_person_off_requests FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.keep_off_request();
CREATE TRIGGER second_person_off_requests_no_truncate BEFORE TRUNCATE ON medicuria_reliability.second_person_off_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_reliability.keep_off_request();
ALTER TABLE medicuria_reliability.second_person_off_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.second_person_off_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_reliability.second_person_off_requests FROM PUBLIC;
CREATE POLICY second_person_off_requests_scope ON medicuria_reliability.second_person_off_requests FOR ALL TO medicuria_reliability_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_reliability.second_person_off_requests TO medicuria_reliability_runtime;
CREATE FUNCTION medicuria_reliability.switching_off_needs_two() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE was jsonb:='1'::jsonb; base bigint:=0;
BEGIN
 IF NEW.setting_key !~ '_needs_second_person$' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN was:=OLD.value; base:=OLD.version; END IF;
 IF was='1'::jsonb AND NEW.value IS DISTINCT FROM '1'::jsonb AND NOT EXISTS(SELECT 1 FROM medicuria_reliability.second_person_off_requests q
   WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.setting_key=NEW.setting_key AND q.base_version=base AND q.requested_by<>NEW.updated_by) THEN
  RAISE EXCEPTION 'm40_setting_needs_second_person: %',NEW.setting_key USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_settings_off_needs_two BEFORE INSERT OR UPDATE ON medicuria_reliability.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.switching_off_needs_two();
REVOKE ALL ON FUNCTION medicuria_reliability.keep_off_request(),medicuria_reliability.switching_off_needs_two() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_reliability_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_reliability_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
