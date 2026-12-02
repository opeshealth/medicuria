-- MEDICURIA V054 - M06 quarantine re-entry. Additive and authority-free (grants and policies live in db/runtime-authority/R054).
--
-- V050 lets a DIFFERENT person release a quarantined measurement, but a release wrote no observation and the same policy would simply quarantine the
-- resubmitted value again. Re-entry closes that loop without trusting the browser: the reviewed (sealed) payload is the ONLY input of the re-entry,
-- under the ORIGINAL command id, and the quarantine row records - once - who re-entered it. A re-entered observation is still an unverified capture
-- that needs the normal independent verification. Nothing here adds a threshold, a code list or an approval.
--
-- Numbering: V051-V053 are taken by the open M07 PR (#340); V054 is the next free number in the M06 range after the collision scan.

ALTER TABLE observation_quarantine ADD COLUMN reentered_by uuid;
ALTER TABLE observation_quarantine ADD COLUMN reentered_at timestamptz;
ALTER TABLE observation_quarantine ADD CONSTRAINT observation_quarantine_reentry_pair CHECK ((reentered_by IS NULL) = (reentered_at IS NULL));
ALTER TABLE observation_quarantine ADD CONSTRAINT observation_quarantine_reentry_released CHECK (reentered_at IS NULL OR status = 'RELEASED');
CREATE INDEX observation_quarantine_released_idx ON observation_quarantine(tenant_id, facility_id, resolved_at, quarantine_id) WHERE status = 'RELEASED' AND reentered_at IS NULL;

-- Content and resolution stay immutable. Two transitions only: QUARANTINED -> RELEASED | DISCARDED (V050) and, once, RELEASED -> RELEASED with the re-entry columns set.
CREATE OR REPLACE FUNCTION observation_quarantine_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'quarantined measurements are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'RELEASED' AND OLD.reentered_at IS NULL AND NEW.status = 'RELEASED' AND NEW.reentered_at IS NOT NULL AND NEW.reentered_by IS NOT NULL
    AND ROW(NEW.tenant_id,NEW.facility_id,NEW.quarantine_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.operation,NEW.observation_code,NEW.unit,NEW.reason_code,NEW.policy_id,NEW.payload_digest,NEW.sealed_payload,NEW.quarantined_by,NEW.quarantined_at,NEW.resolved_by,NEW.resolved_at,NEW.resolution_code)
        IS NOT DISTINCT FROM
        ROW(OLD.tenant_id,OLD.facility_id,OLD.quarantine_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.operation,OLD.observation_code,OLD.unit,OLD.reason_code,OLD.policy_id,OLD.payload_digest,OLD.sealed_payload,OLD.quarantined_by,OLD.quarantined_at,OLD.resolved_by,OLD.resolved_at,OLD.resolution_code) THEN
  RETURN NEW;
 END IF;
 IF OLD.status <> 'QUARANTINED' THEN RAISE EXCEPTION 'a resolved quarantine is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'QUARANTINED' OR NEW.reentered_at IS NOT NULL OR NEW.reentered_by IS NOT NULL OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.quarantine_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.operation,NEW.observation_code,NEW.unit,NEW.reason_code,NEW.policy_id,NEW.payload_digest,NEW.sealed_payload,NEW.quarantined_by,NEW.quarantined_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.quarantine_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.operation,OLD.observation_code,OLD.unit,OLD.reason_code,OLD.policy_id,OLD.payload_digest,OLD.sealed_payload,OLD.quarantined_by,OLD.quarantined_at) THEN
  RAISE EXCEPTION 'quarantine content is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
