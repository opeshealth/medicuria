-- MEDICURIA V1790 (M14, functions only): recovery_handover_needs_second_person at 0 works for the staff who hand over (27 December 2026).
-- With the setting at 0 one person hands over and receives (V1780), but the receiver still had to hold m14:receive, which no job that hands over holds.
-- Now the sender who names themselves needs only their m14:handover right and their shift. Any other receiver still needs m14:receive, and with the
-- setting at 1 (as shipped) nothing changes. No table and no stored row changes. Needs V084 and V1780. Undo: U1790.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION medicuria_operations.m14_sender_on_shift(c uuid,f uuid,who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=c AND g.facility_id=f AND g.actor_id=who AND g.active
  AND 'm14:handover'=ANY(g.permissions) AND g.shift_from<=clock_timestamp() AND g.shift_until>clock_timestamp() AND g.valid_until>clock_timestamp())
$$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_sender_on_shift(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m14_sender_on_shift(uuid,uuid,uuid) TO medicuria_operations_runtime;
-- the V1780 guard, with that one addition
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
 -- one person does both: their right to hand over is enough
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.receiver_id)
  AND NOT (NEW.single_person_allowed AND NEW.receiver_id=NEW.submitted_by AND medicuria_operations.m14_sender_on_shift(NEW.cell_id,NEW.facility_id,NEW.receiver_id)) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
-- the V084 guard, with that one addition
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
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.acknowledged_by)
  AND NOT (r.single_person_allowed AND r.receiver_id=r.submitted_by AND medicuria_operations.m14_sender_on_shift(NEW.cell_id,NEW.facility_id,NEW.acknowledged_by)) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
COMMIT;
