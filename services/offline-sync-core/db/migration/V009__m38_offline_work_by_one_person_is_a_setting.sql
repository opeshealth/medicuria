-- MEDICURIA V009 (M38 only, additive): each second-person rule of offline work is a setting of the hospital (owner order, 2 January 2027). All four ship 1:
-- another person, as before.
--   rules_second_person_required   the rules for one kind of offline work (contracts)
--   device_second_person_required  a new device; a person never confirms alone a device that is bound to themselves, whatever the setting says
--   entry_second_person_required   the confirmation of an offline entry and the decision on a conflict
--   move_second_person_required    moving the ownership of a record to another site
-- The database writes the choice on the record when the first step is taken and checks it there, so no caller chooses for itself and a later change never
-- reopens an older record. Whoever switched a rule off gets no use of it for their own records. The earlier service keeps working: it refuses the same
-- person in every case. Undo: U009.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION medicuria_offline.stamp_single_person() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 -- TG_ARGV: the setting, and the column that names the person of the first step.
 NEW.single_person_allowed:=EXISTS(SELECT 1 FROM medicuria_offline.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id
  AND f.setting_key=TG_ARGV[0] AND f.value='0'::jsonb AND f.updated_by::text IS DISTINCT FROM to_jsonb(NEW)->>TG_ARGV[1]);
 RETURN NEW;
END $t$;
CREATE FUNCTION medicuria_offline.keep_single_person() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed THEN
  RAISE EXCEPTION 'm38_immutable_record: the rule for a second person is kept as recorded' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
ALTER TABLE medicuria_offline.contracts ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_offline.contracts DROP CONSTRAINT contract_checker_independent, ADD CONSTRAINT contract_checker_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR (single_person_allowed));
CREATE TRIGGER contracts_stamp_single_person BEFORE INSERT ON medicuria_offline.contracts FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_single_person('rules_second_person_required','created_by');
CREATE TRIGGER contracts_keep_single_person BEFORE UPDATE ON medicuria_offline.contracts FOR EACH ROW EXECUTE FUNCTION medicuria_offline.keep_single_person();
ALTER TABLE medicuria_offline.devices ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_offline.devices DROP CONSTRAINT verified_by_independent, ADD CONSTRAINT verified_by_independent CHECK(verified_by IS NULL OR verified_by<>registered_by OR (single_person_allowed AND verified_by<>bound_user));
CREATE TRIGGER devices_stamp_single_person BEFORE INSERT ON medicuria_offline.devices FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_single_person('device_second_person_required','registered_by');
CREATE TRIGGER devices_keep_single_person BEFORE UPDATE ON medicuria_offline.devices FOR EACH ROW EXECUTE FUNCTION medicuria_offline.keep_single_person();
ALTER TABLE medicuria_offline.commands ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_offline.commands DROP CONSTRAINT domain_confirmer_independent, ADD CONSTRAINT domain_confirmer_independent CHECK(domain_confirmed_by IS NULL OR domain_confirmed_by<>author_id OR (single_person_allowed));
CREATE TRIGGER commands_stamp_single_person BEFORE INSERT ON medicuria_offline.commands FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_single_person('entry_second_person_required','author_id');
CREATE TRIGGER commands_keep_single_person BEFORE UPDATE ON medicuria_offline.commands FOR EACH ROW EXECUTE FUNCTION medicuria_offline.keep_single_person();
ALTER TABLE medicuria_offline.ownership_transfers ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_offline.ownership_transfers DROP CONSTRAINT transfer_checker_independent, ADD CONSTRAINT transfer_checker_independent CHECK(approved_by IS NULL OR approved_by<>proposed_by OR (single_person_allowed));
CREATE TRIGGER ownership_transfers_stamp_single_person BEFORE INSERT ON medicuria_offline.ownership_transfers FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_single_person('move_second_person_required','proposed_by');
CREATE TRIGGER ownership_transfers_keep_single_person BEFORE UPDATE ON medicuria_offline.ownership_transfers FOR EACH ROW EXECUTE FUNCTION medicuria_offline.keep_single_person();
-- The rule of V003 for a new device, with the choice of the hospital.
CREATE OR REPLACE FUNCTION medicuria_offline.protect_device() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PENDING' OR NEW.verified_by IS NOT NULL THEN
   RAISE EXCEPTION 'm38_invalid_transition: a device must be enrolled PENDING and verified by a second actor' USING ERRCODE='integrity_constraint_violation';
  END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'm38_immutable_record: device identity and cursor' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.last_seq<OLD.last_seq OR NEW.bound_user IS DISTINCT FROM OLD.bound_user OR NEW.device_key IS DISTINCT FROM OLD.device_key
    OR NEW.registered_by IS DISTINCT FROM OLD.registered_by OR NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed
    OR (OLD.status='REVOKED' AND NEW.status<>'REVOKED')
 THEN RAISE EXCEPTION 'm38_immutable_record: device identity and cursor' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status THEN
  IF OLD.status='ACTIVE' AND NEW.status<>'REVOKED' THEN
   RAISE EXCEPTION 'm38_invalid_transition: device status' USING ERRCODE='integrity_constraint_violation';
  END IF;
  IF OLD.status='PENDING' AND NEW.status='ACTIVE' AND NOT (NEW.verified_by IS NOT NULL AND (NEW.verified_by<>OLD.registered_by OR (OLD.single_person_allowed AND NEW.verified_by<>OLD.bound_user))
     AND OLD.enrollment_expires_at IS NOT NULL AND NEW.verified_at<=OLD.enrollment_expires_at AND NEW.enrollment_code_hash IS NULL)
  THEN RAISE EXCEPTION 'm38_invalid_transition: activation needs an independent in-time verification' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF OLD.status='PENDING' AND NEW.status='REVOKED' AND NEW.verified_by IS NOT NULL
  THEN RAISE EXCEPTION 'm38_invalid_transition: unverified device cannot carry verification evidence' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF OLD.status='PENDING' THEN
  -- while pending only the attempt counter moves, or the challenge is re-issued (new hash, later expiry, counter reset)
  IF NEW.verified_by IS NOT NULL OR NEW.session_minutes IS DISTINCT FROM OLD.session_minutes
     OR NOT ((NEW.enrollment_code_hash=OLD.enrollment_code_hash AND NEW.enrollment_expires_at=OLD.enrollment_expires_at AND NEW.enrollment_attempts>=OLD.enrollment_attempts)
          OR (NEW.enrollment_code_hash<>OLD.enrollment_code_hash AND NEW.enrollment_expires_at>=OLD.enrollment_expires_at AND NEW.enrollment_attempts=0))
  THEN RAISE EXCEPTION 'm38_immutable_record: pending enrolment challenge' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 -- verification evidence is write-once once the device has left PENDING
 IF OLD.status<>'PENDING' AND (NEW.verified_by IS DISTINCT FROM OLD.verified_by OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
    OR NEW.enrollment_expires_at IS DISTINCT FROM OLD.enrollment_expires_at OR NEW.session_minutes IS DISTINCT FROM OLD.session_minutes)
 THEN RAISE EXCEPTION 'm38_immutable_record: verification evidence' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
-- Who settles a conflict was checked by the service only; the database now checks it too, with the choice written on the entry.
CREATE FUNCTION medicuria_offline.conflict_second_person() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NEW.resolved_by IS NOT NULL AND NEW.resolved_by IS DISTINCT FROM OLD.resolved_by AND EXISTS(SELECT 1 FROM medicuria_offline.commands c
   WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.id=NEW.command_row AND c.author_id=NEW.resolved_by AND NOT c.single_person_allowed) THEN
  RAISE EXCEPTION 'm38_second_person: another person settles the conflict' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER conflicts_second_person BEFORE UPDATE ON medicuria_offline.conflicts FOR EACH ROW EXECUTE FUNCTION medicuria_offline.conflict_second_person();
REVOKE ALL ON FUNCTION medicuria_offline.stamp_single_person(),medicuria_offline.keep_single_person(),medicuria_offline.conflict_second_person() FROM PUBLIC;

-- Switching a second person off takes two people: the first asks, another person sends the same change. Nothing is ever edited or removed here.
CREATE TABLE medicuria_offline.second_person_off_requests(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key LIKE '%\_second\_person\_required'),
 base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key,base_version)
);
CREATE FUNCTION medicuria_offline.keep_off_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'a request to switch a second person off is permanent' USING ERRCODE='integrity_constraint_violation'; END $t$;
REVOKE ALL ON FUNCTION medicuria_offline.keep_off_request() FROM PUBLIC;
CREATE TRIGGER second_person_off_requests_keep BEFORE UPDATE OR DELETE ON medicuria_offline.second_person_off_requests FOR EACH ROW EXECUTE FUNCTION medicuria_offline.keep_off_request();
CREATE TRIGGER second_person_off_requests_no_truncate BEFORE TRUNCATE ON medicuria_offline.second_person_off_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_offline.keep_off_request();
ALTER TABLE medicuria_offline.second_person_off_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_offline.second_person_off_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_offline.second_person_off_requests FROM PUBLIC;
CREATE POLICY second_person_off_requests_scope ON medicuria_offline.second_person_off_requests FOR ALL TO medicuria_offline_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_offline.second_person_off_requests TO medicuria_offline_runtime;
CREATE FUNCTION medicuria_offline.switching_off_needs_two() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE was jsonb:='1'::jsonb; base bigint:=0;
BEGIN
 IF right(NEW.setting_key,23)<>'_second_person_required' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN was:=OLD.value; base:=OLD.version; END IF;
 IF was='1'::jsonb AND NEW.value IS DISTINCT FROM '1'::jsonb AND NOT EXISTS(SELECT 1 FROM medicuria_offline.second_person_off_requests q
   WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.setting_key=NEW.setting_key AND q.base_version=base AND q.requested_by<>NEW.updated_by) THEN
  RAISE EXCEPTION 'm38_setting_needs_second_person: %',NEW.setting_key USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_offline.switching_off_needs_two() FROM PUBLIC;
CREATE TRIGGER facility_settings_off_needs_two BEFORE INSERT OR UPDATE ON medicuria_offline.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_offline.switching_off_needs_two();
-- Which jobs may be the second person (setting m38: second jobs). No row means BY_RIGHT: everybody who holds the right, as before. A pick only narrows that
-- circle: the right and the other person are still asked. The pick in force is written on the record when it is decided (second_jobs), and the jobs of the
-- person come from the verified sign-in (medicuria.jobs, set by the service for each transaction). One row per change; nothing is edited or removed.
CREATE TABLE medicuria_offline.second_job_picks(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,version integer NOT NULL CHECK(version>=1),
 jobs varchar(300) NOT NULL CHECK(jobs ~ '^(BY_RIGHT|JOB_[A-Z0-9_]{2,44})(,(BY_RIGHT|JOB_[A-Z0-9_]{2,44})){0,5}$'),
 changed_by uuid NOT NULL,reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version));
CREATE FUNCTION medicuria_offline.keep_second_job_pick() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'a pick of jobs is permanent' USING ERRCODE='integrity_constraint_violation'; END $t$;
CREATE TRIGGER second_job_picks_keep BEFORE UPDATE OR DELETE ON medicuria_offline.second_job_picks FOR EACH ROW EXECUTE FUNCTION medicuria_offline.keep_second_job_pick();
CREATE TRIGGER second_job_picks_no_truncate BEFORE TRUNCATE ON medicuria_offline.second_job_picks FOR EACH STATEMENT EXECUTE FUNCTION medicuria_offline.keep_second_job_pick();
ALTER TABLE medicuria_offline.second_job_picks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_offline.second_job_picks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_offline.second_job_picks FROM PUBLIC;
CREATE POLICY second_job_picks_scope ON medicuria_offline.second_job_picks FOR ALL TO medicuria_offline_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_offline.second_job_picks TO medicuria_offline_runtime;
-- The pick in force; refuses the decision when the person holds none of its jobs.
CREATE FUNCTION medicuria_offline.second_jobs_now(c uuid,f uuid) RETURNS varchar LANGUAGE plpgsql STABLE AS $t$
DECLARE pick varchar:=COALESCE((SELECT p.jobs FROM medicuria_offline.second_job_picks p WHERE p.cell_id=c AND p.facility_id=f ORDER BY p.version DESC LIMIT 1),'BY_RIGHT');
BEGIN
 IF NOT string_to_array(pick,',') && (string_to_array(COALESCE(current_setting('medicuria.jobs',true),''),',')||'BY_RIGHT'::text) THEN
  RAISE EXCEPTION 'second_job_required' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN pick;
END $t$;
-- TG_ARGV: the column of the person who decides. Runs after every other trigger of the table (order of the names), so no guard sees the stamp as a change.
CREATE FUNCTION medicuria_offline.stamp_second_jobs() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE who text:=to_jsonb(NEW)->>TG_ARGV[0]; was text;
BEGIN
 IF TG_OP='UPDATE' THEN was:=to_jsonb(OLD)->>TG_ARGV[0]; NEW.second_jobs:=OLD.second_jobs; ELSE NEW.second_jobs:='BY_RIGHT'; END IF;
 IF who IS NOT NULL AND who IS DISTINCT FROM was THEN NEW.second_jobs:=medicuria_offline.second_jobs_now(NEW.cell_id,NEW.facility_id); END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_offline.keep_second_job_pick(),medicuria_offline.second_jobs_now(uuid,uuid),medicuria_offline.stamp_second_jobs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_offline.second_jobs_now(uuid,uuid) TO medicuria_offline_runtime;
ALTER TABLE medicuria_offline.contracts ADD COLUMN second_jobs varchar(300) NOT NULL DEFAULT 'BY_RIGHT';
CREATE TRIGGER zz_contracts_second_jobs BEFORE INSERT OR UPDATE ON medicuria_offline.contracts FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_second_jobs('approved_by');
ALTER TABLE medicuria_offline.devices ADD COLUMN second_jobs varchar(300) NOT NULL DEFAULT 'BY_RIGHT';
CREATE TRIGGER zz_devices_second_jobs BEFORE INSERT OR UPDATE ON medicuria_offline.devices FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_second_jobs('verified_by');
ALTER TABLE medicuria_offline.ownership_transfers ADD COLUMN second_jobs varchar(300) NOT NULL DEFAULT 'BY_RIGHT';
CREATE TRIGGER zz_ownership_transfers_second_jobs BEFORE INSERT OR UPDATE ON medicuria_offline.ownership_transfers FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_second_jobs('approved_by');
ALTER TABLE medicuria_offline.conflicts ADD COLUMN second_jobs varchar(300) NOT NULL DEFAULT 'BY_RIGHT';
CREATE TRIGGER zz_conflicts_second_jobs BEFORE INSERT OR UPDATE ON medicuria_offline.conflicts FOR EACH ROW EXECUTE FUNCTION medicuria_offline.stamp_second_jobs('resolved_by');
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_offline_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_offline_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
