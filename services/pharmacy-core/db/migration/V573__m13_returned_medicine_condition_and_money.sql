-- MEDICURIA M13 V573 (additive) - whose medicine came back, in what state, and whether the patient wants the money.
--  * A return that does not start from a supply names the patient and the condition. Existing requests keep what they have.
--  * A damaged medicine, or one whose storage nobody knows, never becomes stock again: it goes to the quarantine place or is destroyed.
--  * QUARANTINE brings it into the hospital's quarantine place (setting DISPENSING/QUARANTINE_PLACES), from which nothing can be reserved or used.
--  * refund_asked: a return from a supply that billing takes off the bill once a second person approved it (operations reads it, see pharmacy__m19_capture.sql).
-- No new grant: R001 covers the whole table.
BEGIN;
ALTER TABLE medicuria_pharmacy.movement_requests
 ADD COLUMN return_condition varchar(13),
 ADD COLUMN return_patient_ref uuid,
 ADD COLUMN refund_asked boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT movement_return_shape,
 ADD CONSTRAINT movement_return_shape CHECK(
  (movement_type = 'RETURN' AND (return_outcome IS NULL OR return_outcome IN ('BACK_TO_STOCK','QUARANTINE','DESTROY')) AND (dispense_id IS NULL OR return_outcome IS NOT NULL))
  OR (movement_type <> 'RETURN' AND dispense_id IS NULL AND return_outcome IS NULL AND return_condition IS NULL AND return_patient_ref IS NULL)),
 ADD CONSTRAINT movement_return_condition CHECK(return_condition IS NULL OR return_condition IN ('SEALED_GOOD','DAMAGED','UNKNOWN')),
 ADD CONSTRAINT movement_return_not_for_stock CHECK(return_condition IS NULL OR return_condition = 'SEALED_GOOD' OR return_outcome IN ('QUARANTINE','DESTROY')),
 ADD CONSTRAINT movement_return_refund CHECK(NOT refund_asked OR dispense_id IS NOT NULL);

-- The places nothing is given from: the hospital's setting, otherwise QUARANTINE.
CREATE FUNCTION medicuria_pharmacy.is_quarantine_place(p_cell uuid,p_facility uuid,p_location text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT coalesce((SELECT v.body->'codes' ? p_location FROM medicuria_pharmacy.governed_config_versions v
   WHERE v.cell_id = p_cell AND v.facility_id = p_facility AND v.kind = 'DISPENSING' AND v.config_key = 'QUARANTINE_PLACES' AND v.status = 'ACTIVE'
    AND jsonb_typeof(v.body->'codes') = 'array' AND jsonb_array_length(v.body->'codes') > 0 LIMIT 1), p_location = 'QUARANTINE')
$f$;

CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_movement_return() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE d medicuria_pharmacy.dispenses%ROWTYPE; back numeric;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF (NEW.dispense_id,NEW.return_outcome,NEW.return_condition,NEW.return_patient_ref,NEW.refund_asked)
    IS DISTINCT FROM (OLD.dispense_id,OLD.return_outcome,OLD.return_condition,OLD.return_patient_ref,OLD.refund_asked) THEN
   RAISE EXCEPTION 'movement requests are immutable' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.dispense_id IS NULL THEN
  IF NEW.movement_type = 'RETURN' AND (NEW.return_condition IS NULL OR NEW.return_patient_ref IS NULL OR NEW.return_outcome IS NULL) THEN
   RAISE EXCEPTION 'a return names the patient, the condition and what happens to it' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO d FROM medicuria_pharmacy.dispenses WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND dispense_id = NEW.dispense_id FOR UPDATE;
 SELECT coalesce(sum(r.quantity),0) INTO back FROM medicuria_pharmacy.movement_requests r
  WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.dispense_id = NEW.dispense_id AND r.status <> 'REJECTED';
 IF d.status NOT IN ('HANDED_OVER','RECONCILED') OR d.batch_id <> NEW.batch_id OR back + NEW.quantity > d.quantity THEN
  RAISE EXCEPTION 'a return cannot be more than what was given, from another batch' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;

-- What is to be destroyed never enters stock (V570); what is quarantined enters only a quarantine place, and nothing leaves such a place towards a patient.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_ledger_destroyed() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE o text;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT r.return_outcome INTO o FROM medicuria_pharmacy.movement_requests r WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.movement_id = NEW.movement_id;
  IF o = 'DESTROY' THEN RAISE EXCEPTION 'a return to be destroyed never enters stock' USING ERRCODE = '23514'; END IF;
  IF o = 'QUARANTINE' AND NOT medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
   RAISE EXCEPTION 'a quarantined return enters a quarantine place only' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.entry_type IN ('RESERVE','WARD_USE') AND medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
  RAISE EXCEPTION 'nothing is given from a quarantine place' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
-- V002: an entry repeats its approved request. The one difference allowed is the place of a quarantined return: the request names the place it came back
-- to, the entry a quarantine place. Type, batch, quantity and approval are compared as before.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_ledger_entry() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE m medicuria_pharmacy.movement_requests%ROWTYPE;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT * INTO m FROM medicuria_pharmacy.movement_requests
   WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND movement_id = NEW.movement_id;
  IF NOT FOUND OR m.status <> 'APPROVED' OR m.movement_type <> NEW.entry_type OR m.batch_id <> NEW.batch_id
     OR m.quantity <> abs(NEW.on_hand_delta)
     OR (m.location_code <> NEW.location_code AND NOT (m.return_outcome IS NOT DISTINCT FROM 'QUARANTINE'
         AND medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code))) THEN
   RAISE EXCEPTION 'a stock movement needs its approved request' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE INDEX movement_requests_refund_idx ON medicuria_pharmacy.movement_requests(cell_id,facility_id,decided_at) WHERE refund_asked AND status = 'APPROVED';
COMMIT;
