-- MEDICURIA M02 V008 - waitlist priority and preferred window, offer expiry with release back to WAITING, and slot block reasons (availability exceptions).
-- Additive and authority-free: the runtime role already holds INSERT/UPDATE on waitlist and slots (V001); no grant or policy changes.
-- Priority is an ordering rank chosen by the caller (1 = served first); it carries no clinical meaning and no threshold is defined here.
BEGIN;
ALTER TABLE medicuria_schedule.waitlist
 ADD COLUMN priority smallint NOT NULL DEFAULT 5 CHECK(priority BETWEEN 1 AND 9),
 ADD COLUMN preferred_from timestamptz,
 ADD COLUMN preferred_until timestamptz,
 ADD COLUMN offer_expires_at timestamptz,
 ADD CONSTRAINT m02_waitlist_preferred_window CHECK(preferred_from IS NULL OR preferred_until IS NULL OR preferred_until>preferred_from),
 ADD CONSTRAINT m02_waitlist_expiry_only_when_offered CHECK(offer_expires_at IS NULL OR status IN('OFFERED','BOOKED'));
ALTER TABLE medicuria_schedule.slots
 ADD COLUMN block_reason varchar(64) CHECK(block_reason IS NULL OR block_reason ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 ADD CONSTRAINT m02_slot_block_reason CHECK(status='BLOCKED' OR block_reason IS NULL);
CREATE INDEX m02_waitlist_queue ON medicuria_schedule.waitlist(cell_id,facility_id,resource_id,priority,created_at) WHERE status='WAITING';
CREATE OR REPLACE FUNCTION medicuria_schedule.waitlist_state_guard()
RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_waitlist_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'WAITING' OR NEW.version<>1 OR NEW.offered_slot_id IS NOT NULL
   OR NEW.appointment_id IS NOT NULL OR NEW.offer_expires_at IS NOT NULL THEN
   RAISE EXCEPTION 'm02_waitlist_intake_denied' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 OR
  ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.proof_id,
      NEW.resource_id,NEW.created_by,NEW.created_at,NEW.priority,NEW.preferred_from,NEW.preferred_until)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.proof_id,
      OLD.resource_id,OLD.created_by,OLD.created_at,OLD.priority,OLD.preferred_from,OLD.preferred_until)
  OR NOT ((OLD.status='WAITING' AND NEW.status='OFFERED') OR
          (OLD.status='OFFERED' AND NEW.status='BOOKED') OR
          (OLD.status='OFFERED' AND NEW.status='WAITING' AND OLD.offer_expires_at IS NOT NULL
           AND OLD.offer_expires_at<=clock_timestamp() AND NEW.offered_slot_id IS NULL AND NEW.offer_expires_at IS NULL)) THEN
  RAISE EXCEPTION 'm02_waitlist_transition_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
