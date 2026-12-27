-- MEDICURIA U1790 - takes V1790 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Stored rows stay valid. A hand-over a person sent to themselves and has not accepted yet is then reassigned to somebody who may receive.
-- Remove V1790 from the migrator's list by hand afterwards.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE OR REPLACE FUNCTION medicuria_operations.m14_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest bigint;
BEGIN
 PERFORM 1 FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id AND state='RECOVERY' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'm14_handover_wrong_case_state'; END IF;
 SELECT COALESCE(max(revision),0) INTO latest FROM medicuria_operations.m14_handover_requests
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF NEW.revision<>latest+1 THEN RAISE EXCEPTION 'm14_stale_handover_request'; END IF;
 -- nobody who has sent this handover may later be named as its receiver, so a colleague cannot route it back to the sender
 IF NOT NEW.single_person_allowed AND EXISTS(SELECT 1 FROM medicuria_operations.m14_handover_requests p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
    AND p.case_id=NEW.case_id AND p.submitted_by=NEW.receiver_id) THEN RAISE EXCEPTION 'm14_independent_receiver_required'; END IF;
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.receiver_id) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION medicuria_operations.m14_receiver_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r medicuria_operations.m14_handover_requests%ROWTYPE;
BEGIN
 PERFORM 1 FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id FOR UPDATE;
 SELECT * INTO r FROM medicuria_operations.m14_handover_requests WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR r.request_id IS DISTINCT FROM NEW.request_id OR NEW.acknowledged_by IS DISTINCT FROM r.receiver_id
   OR NEW.acknowledged_by IS DISTINCT FROM NULLIF(current_setting('medicuria.m14_actor',true),'')::uuid
   OR ROW(NEW.receiver_id,NEW.receiver_name,NEW.completed_by,NEW.destination_code)
      IS DISTINCT FROM ROW(r.receiver_id,r.receiver_name,r.submitted_by,r.destination_code) THEN
  RAISE EXCEPTION 'm14_receiver_acknowledgement_required';
 END IF;
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.acknowledged_by) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
DROP FUNCTION medicuria_operations.m14_sender_on_shift(uuid,uuid,uuid);
COMMIT;
