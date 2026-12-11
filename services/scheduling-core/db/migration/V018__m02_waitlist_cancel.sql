-- MEDICURIA M02 V018 - a waitlist entry can be cancelled, with a coded reason.
-- WAITING or OFFERED may move to CANCELLED; an open offer is withdrawn at the same time (offered slot and expiry cleared).
-- BOOKED and CANCELLED stay final. Every other transition rule of V008 is kept unchanged; the guard is replaced as a whole.
-- Additive: one nullable column and one check. The runtime role already holds UPDATE on waitlist (V001); no grant or policy changes.
-- Safe to apply again (IF NOT EXISTS, CREATE OR REPLACE, constraint added only when missing).
BEGIN;
ALTER TABLE medicuria_schedule.waitlist ADD COLUMN IF NOT EXISTS cancel_reason varchar(64);
DO $c$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='m02_waitlist_cancel_reason'
                AND conrelid='medicuria_schedule.waitlist'::regclass) THEN
  ALTER TABLE medicuria_schedule.waitlist ADD CONSTRAINT m02_waitlist_cancel_reason
   CHECK((status='CANCELLED' AND cancel_reason ~ '^[A-Z][A-Z0-9_]{1,63}$') OR (status<>'CANCELLED' AND cancel_reason IS NULL));
 END IF;
END $c$;
CREATE OR REPLACE FUNCTION medicuria_schedule.waitlist_state_guard()
RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_waitlist_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'WAITING' OR NEW.version<>1 OR NEW.offered_slot_id IS NOT NULL
   OR NEW.appointment_id IS NOT NULL OR NEW.offer_expires_at IS NOT NULL OR NEW.cancel_reason IS NOT NULL THEN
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
           AND OLD.offer_expires_at<=clock_timestamp() AND NEW.offered_slot_id IS NULL AND NEW.offer_expires_at IS NULL) OR
          (OLD.status IN('WAITING','OFFERED') AND NEW.status='CANCELLED'
           AND NEW.offered_slot_id IS NULL AND NEW.offer_expires_at IS NULL AND NEW.appointment_id IS NULL)) THEN
  RAISE EXCEPTION 'm02_waitlist_transition_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
