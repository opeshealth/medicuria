-- Undo of V009, after the earlier service runs again. It stops when one person decided alone: such a record has no place in the older rules.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL row_security=off;
DO $u$
DECLARE n bigint;
BEGIN
 SELECT (SELECT count(*) FROM medicuria_offline.conflicts x JOIN medicuria_offline.commands c ON c.id=x.command_row WHERE x.resolved_by=c.author_id)
  +(SELECT count(*) FROM medicuria_offline.contracts WHERE approved_by=created_by)
  +(SELECT count(*) FROM medicuria_offline.devices WHERE verified_by=registered_by)
  +(SELECT count(*) FROM medicuria_offline.commands WHERE domain_confirmed_by=author_id)
  +(SELECT count(*) FROM medicuria_offline.ownership_transfers WHERE approved_by=proposed_by)
  INTO n;
 IF n>0 THEN RAISE EXCEPTION 'V009 is in use: % rows',n; END IF;
END $u$;
DO $p$ BEGIN IF EXISTS(SELECT 1 FROM medicuria_offline.second_job_picks) THEN RAISE EXCEPTION 'the hospital picked jobs: keep V009'; END IF; END $p$;
DROP TRIGGER zz_contracts_second_jobs ON medicuria_offline.contracts;
ALTER TABLE medicuria_offline.contracts DROP COLUMN second_jobs;
DROP TRIGGER zz_devices_second_jobs ON medicuria_offline.devices;
ALTER TABLE medicuria_offline.devices DROP COLUMN second_jobs;
DROP TRIGGER zz_ownership_transfers_second_jobs ON medicuria_offline.ownership_transfers;
ALTER TABLE medicuria_offline.ownership_transfers DROP COLUMN second_jobs;
DROP TRIGGER zz_conflicts_second_jobs ON medicuria_offline.conflicts;
ALTER TABLE medicuria_offline.conflicts DROP COLUMN second_jobs;
DROP FUNCTION medicuria_offline.stamp_second_jobs();
DROP TRIGGER facility_settings_off_needs_two ON medicuria_offline.facility_settings;
DROP FUNCTION medicuria_offline.switching_off_needs_two();
DROP TABLE medicuria_offline.second_person_off_requests;
DROP FUNCTION medicuria_offline.keep_off_request();
DROP TRIGGER conflicts_second_person ON medicuria_offline.conflicts;
DROP FUNCTION medicuria_offline.conflict_second_person();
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
    OR NEW.registered_by IS DISTINCT FROM OLD.registered_by
    OR (OLD.status='REVOKED' AND NEW.status<>'REVOKED')
 THEN RAISE EXCEPTION 'm38_immutable_record: device identity and cursor' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status THEN
  IF OLD.status='ACTIVE' AND NEW.status<>'REVOKED' THEN
   RAISE EXCEPTION 'm38_invalid_transition: device status' USING ERRCODE='integrity_constraint_violation';
  END IF;
  IF OLD.status='PENDING' AND NEW.status='ACTIVE' AND NOT (NEW.verified_by IS NOT NULL AND NEW.verified_by<>OLD.registered_by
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
DROP TRIGGER contracts_stamp_single_person ON medicuria_offline.contracts;
DROP TRIGGER contracts_keep_single_person ON medicuria_offline.contracts;
ALTER TABLE medicuria_offline.contracts DROP CONSTRAINT contract_checker_independent, ADD CONSTRAINT contract_checker_independent CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_offline.contracts DROP COLUMN single_person_allowed;
DROP TRIGGER devices_stamp_single_person ON medicuria_offline.devices;
DROP TRIGGER devices_keep_single_person ON medicuria_offline.devices;
ALTER TABLE medicuria_offline.devices DROP CONSTRAINT verified_by_independent, ADD CONSTRAINT verified_by_independent CHECK(verified_by IS NULL OR verified_by<>registered_by);
ALTER TABLE medicuria_offline.devices DROP COLUMN single_person_allowed;
DROP TRIGGER commands_stamp_single_person ON medicuria_offline.commands;
DROP TRIGGER commands_keep_single_person ON medicuria_offline.commands;
ALTER TABLE medicuria_offline.commands DROP CONSTRAINT domain_confirmer_independent, ADD CONSTRAINT domain_confirmer_independent CHECK(domain_confirmed_by IS NULL OR domain_confirmed_by<>author_id);
ALTER TABLE medicuria_offline.commands DROP COLUMN single_person_allowed;
DROP TRIGGER ownership_transfers_stamp_single_person ON medicuria_offline.ownership_transfers;
DROP TRIGGER ownership_transfers_keep_single_person ON medicuria_offline.ownership_transfers;
ALTER TABLE medicuria_offline.ownership_transfers DROP CONSTRAINT transfer_checker_independent, ADD CONSTRAINT transfer_checker_independent CHECK(approved_by IS NULL OR approved_by<>proposed_by);
ALTER TABLE medicuria_offline.ownership_transfers DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_offline.keep_single_person();
DROP FUNCTION medicuria_offline.stamp_single_person();
DROP FUNCTION medicuria_offline.second_jobs_now(uuid,uuid);
DROP TABLE medicuria_offline.second_job_picks;
DROP FUNCTION medicuria_offline.keep_second_job_pick();
COMMIT;
