-- MEDICURIA V630: blood transfusion request lifecycle (M15). Extends V600 doctor blood requests with the date and time the blood is
-- required by and the full lifecycle REQUESTED -> ACKNOWLEDGED -> CROSSMATCHED -> RESERVED -> ISSUED -> CLOSED, or CANCELLED.
-- RESERVED and ISSUED are set by the unit actions RESERVE and ISSUE when the reservation's requestRef is the request id (same patient,
-- enforced below); CROSSMATCH and CLOSE are blood bank decisions; CANCEL is the requester's or the blood bank's.
-- Additive only: V600 is not edited. Requests are never deleted. Events stay append-only; outbox in the same transaction (Java).
BEGIN;

ALTER TABLE medicuria_operations.blood_requests ADD COLUMN required_by timestamptz;

ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT IF EXISTS blood_requests_status_check;
ALTER TABLE medicuria_operations.blood_requests ADD CONSTRAINT blood_requests_status_check
 CHECK(status IN('REQUESTED','ACKNOWLEDGED','CROSSMATCHED','RESERVED','ISSUED','CLOSED','CANCELLED'));
ALTER TABLE medicuria_operations.blood_request_events DROP CONSTRAINT IF EXISTS blood_request_events_action_check;
ALTER TABLE medicuria_operations.blood_request_events ADD CONSTRAINT blood_request_events_action_check
 CHECK(action IN('REQUESTED','ACKNOWLEDGED','CROSSMATCHED','RESERVED','ISSUED','CLOSED','CANCELLED'));

-- Identity (now including required_by) never changes; status moves only along the lifecycle, one version at a time.
CREATE OR REPLACE FUNCTION medicuria_operations.blood_request_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF ROW(NEW.request_id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.product,NEW.units,NEW.urgency,NEW.haemoglobin_g_dl,NEW.indication,
        NEW.consent_recorded,NEW.requested_by,NEW.command_id,NEW.request_sha256,NEW.created_at,NEW.required_by) IS DISTINCT FROM
    ROW(OLD.request_id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.product,OLD.units,OLD.urgency,OLD.haemoglobin_g_dl,OLD.indication,
        OLD.consent_recorded,OLD.requested_by,OLD.command_id,OLD.request_sha256,OLD.created_at,OLD.required_by) THEN
  RAISE EXCEPTION 'blood_request_immutable' USING ERRCODE='23514'; END IF;
 IF NOT (
   (OLD.status='REQUESTED'    AND NEW.status IN('ACKNOWLEDGED','CROSSMATCHED','RESERVED','CANCELLED')) OR
   (OLD.status='ACKNOWLEDGED' AND NEW.status IN('CROSSMATCHED','RESERVED','CANCELLED')) OR
   (OLD.status='CROSSMATCHED' AND NEW.status IN('RESERVED','CANCELLED')) OR
   (OLD.status='RESERVED'     AND NEW.status IN('ISSUED','CANCELLED')) OR
   (OLD.status='ISSUED'       AND NEW.status='CLOSED')) THEN
  RAISE EXCEPTION 'blood_request_closed' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'blood_request_version_invalid' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;

-- A reservation that names a request (requestRef = request id) must be for that request's patient and an open request.
CREATE FUNCTION medicuria_operations.blood_reservation_request_link() RETURNS trigger LANGUAGE plpgsql AS $l$
DECLARE r record;
BEGIN
 IF NEW.request_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  SELECT patient_ref,status INTO r FROM medicuria_operations.blood_requests
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND request_id=NEW.request_ref::uuid;
  IF FOUND THEN
   IF r.patient_ref<>NEW.patient_ref THEN RAISE EXCEPTION 'blood_request_patient_mismatch' USING ERRCODE='23514'; END IF;
   IF r.status IN('ISSUED','CLOSED','CANCELLED') THEN RAISE EXCEPTION 'blood_request_closed' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $l$;
CREATE TRIGGER blood_reservation_request_link BEFORE INSERT ON medicuria_operations.blood_reservations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_reservation_request_link();

CREATE INDEX blood_requests_open ON medicuria_operations.blood_requests(cell_id,facility_id,status,required_by NULLS LAST)
 WHERE status NOT IN('CLOSED','CANCELLED');
COMMIT;
