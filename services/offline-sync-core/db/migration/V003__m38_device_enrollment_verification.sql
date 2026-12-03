-- MEDICURIA V003 (M38 only, additive): two-step device enrolment (maker-checker).
-- A device is registered PENDING with a one-time verification challenge (only its salted SHA-256 is stored) and becomes ACTIVE only when a
-- DIFFERENT actor presents the code before it expires. Guards live in the database: direct ACTIVE inserts, self-verification, late
-- verification, status regression and command intake from a PENDING device are all rejected by triggers/constraints.
-- Devices that were ACTIVE before this migration keep status ACTIVE with verified_by NULL (legacy, unverified) and are surfaced as such.
BEGIN;
ALTER TABLE medicuria_offline.devices DROP CONSTRAINT devices_status_check;
ALTER TABLE medicuria_offline.devices
 ADD CONSTRAINT devices_status_check CHECK(status IN ('PENDING','ACTIVE','REVOKED')),
 ADD COLUMN session_minutes int CHECK(session_minutes BETWEEN 5 AND 1440),
 ADD COLUMN enrollment_code_hash char(64) CHECK(enrollment_code_hash ~ '^[0-9a-f]{64}$'),
 ADD COLUMN enrollment_expires_at timestamptz,
 ADD COLUMN enrollment_attempts int NOT NULL DEFAULT 0 CHECK(enrollment_attempts BETWEEN 0 AND 20),
 ADD COLUMN enrollment_command_id uuid,
 ADD COLUMN verified_by uuid,
 ADD COLUMN verified_at timestamptz,
 ADD CONSTRAINT pending_has_challenge CHECK(status<>'PENDING' OR (enrollment_code_hash IS NOT NULL AND enrollment_expires_at IS NOT NULL AND session_minutes IS NOT NULL AND verified_by IS NULL)),
 ADD CONSTRAINT challenge_only_while_pending CHECK(status='PENDING' OR enrollment_code_hash IS NULL),
 ADD CONSTRAINT verified_pair CHECK((verified_by IS NULL)=(verified_at IS NULL)),
 ADD CONSTRAINT verified_by_independent CHECK(verified_by IS NULL OR verified_by<>registered_by),
 ADD CONSTRAINT verified_in_window CHECK(verified_at IS NULL OR (enrollment_expires_at IS NOT NULL AND verified_at<=enrollment_expires_at));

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
DROP TRIGGER devices_protect ON medicuria_offline.devices;
CREATE TRIGGER devices_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_offline.devices FOR EACH ROW EXECUTE FUNCTION medicuria_offline.protect_device();

-- a PENDING device can never deliver queued work
CREATE FUNCTION medicuria_offline.guard_command_device() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_offline.devices d WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.id=NEW.device_id AND d.status='PENDING') THEN
  RAISE EXCEPTION 'm38_invalid_transition: device pending verification' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER commands_device_active BEFORE INSERT ON medicuria_offline.commands FOR EACH ROW EXECUTE FUNCTION medicuria_offline.guard_command_device();
COMMIT;
