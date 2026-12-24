-- MEDICURIA V1292 (M15, additive): two repairs of the blood bank hand-offs (drawing 16).
-- 1. "Receive on the ward": the nurse who receives an issued bag is recorded on the reservation, once, and is never the person who issued it.
-- 2. A request for several units: once its first unit has been issued the request is ISSUED, and V655 then refused every further unit of the
--    same request. A further reservation is now accepted while fewer units are held or used for it than were asked. A closed, cancelled or
--    refused request still takes none, and the patient must still match.
-- No new table: the V090 FORCE row-level security, grants and M39 write fence of blood_reservations cover the new columns.
BEGIN;

ALTER TABLE medicuria_operations.blood_reservations
 ADD COLUMN ward_received_by uuid,
 ADD COLUMN ward_received_at timestamptz,
 ADD CONSTRAINT blood_ward_receipt_complete CHECK((ward_received_by IS NULL)=(ward_received_at IS NULL)),
 -- Second person, whatever writes the row: nobody receives on the ward what they issued.
 ADD CONSTRAINT blood_ward_receipt_second_person CHECK(ward_received_by IS NULL OR (issued_by IS NOT NULL AND ward_received_by<>issued_by));

-- Written once, only while the unit is out of the blood bank, and never changed afterwards.
CREATE FUNCTION medicuria_operations.blood_ward_receipt_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF ROW(NEW.ward_received_by,NEW.ward_received_at) IS DISTINCT FROM ROW(OLD.ward_received_by,OLD.ward_received_at)
    AND (OLD.ward_received_by IS NOT NULL OR OLD.status<>'ISSUED' OR NEW.status<>'ISSUED') THEN
  RAISE EXCEPTION 'blood_ward_receipt_fixed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_ward_receipt_guard BEFORE UPDATE ON medicuria_operations.blood_reservations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_ward_receipt_guard();
REVOKE ALL ON FUNCTION medicuria_operations.blood_ward_receipt_guard() FROM PUBLIC;

-- The V655 rule, plus: an ISSUED request may take its remaining units. Reservations given back (RELEASED, RETURNED) do not count.
CREATE OR REPLACE FUNCTION medicuria_operations.blood_reservation_request_link() RETURNS trigger LANGUAGE plpgsql AS $l$
DECLARE r record;
BEGIN
 IF NEW.request_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  -- The lock keeps two reservations made at the same moment from both taking the last unit asked for.
  SELECT patient_ref,status,units INTO r FROM medicuria_operations.blood_requests
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND request_id=NEW.request_ref::uuid FOR UPDATE;
  IF FOUND THEN
   IF r.patient_ref<>NEW.patient_ref THEN RAISE EXCEPTION 'blood_request_patient_mismatch' USING ERRCODE='23514'; END IF;
   IF r.status IN('CLOSED','CANCELLED','REFUSED') THEN RAISE EXCEPTION 'blood_request_closed' USING ERRCODE='23514'; END IF;
   IF r.status='ISSUED' AND (SELECT count(*) FROM medicuria_operations.blood_reservations x WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id
       AND x.request_ref=NEW.request_ref AND x.status NOT IN('RELEASED','RETURNED'))>=r.units THEN
    RAISE EXCEPTION 'blood_request_closed' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $l$;
COMMIT;
