-- MEDICURIA V1516 - M08: a stop that came from changed safety data lifts by itself when the order was checked again and passed.
-- V063 stops every released and not yet handed over medicine when the patient's safety data change. The re-check of the order then passed or did not, but the stop stayed in
-- both cases, and two people had to settle it. Now a passed re-check writes lifted_at, in its own transaction and with its event to the pharmacy.
-- Only the reason SAFETY_REVISION_ADVANCED, only without a hand-over and only while nobody settled it. The stop of a doctor is never lifted here.
-- The next change of the safety data, or a doctor, stops the same release again: lifted_at is emptied, lift_count keeps how often it was lifted.
-- Resolutions stay as they are: set once, by people. No row is changed. Undo: undo/U1516__m08_stop_lifted_after_the_new_check.sql
-- Apply R1516 straight after this file
BEGIN;
ALTER TABLE medication_release_stops
 ADD COLUMN lifted_at timestamptz,
 ADD COLUMN lift_count integer NOT NULL DEFAULT 0 CHECK (lift_count >= 0);
CREATE OR REPLACE FUNCTION medication_stop_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a stop is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  NEW.lifted_at := NULL; NEW.lift_count := 0;
  RETURN NEW;
 END IF;
 IF OLD.resolution IS NOT NULL THEN RAISE EXCEPTION 'a stop resolution is set once' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.ticket_id,NEW.order_id) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.ticket_id,OLD.order_id) THEN
  RAISE EXCEPTION 'stop identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 -- Who stopped, when and why changes only when a lifted stop is raised again.
 IF NOT (OLD.lifted_at IS NOT NULL AND NEW.lifted_at IS NULL)
    AND ROW(NEW.reason_code,NEW.requested_by,NEW.requested_at) IS DISTINCT FROM ROW(OLD.reason_code,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'stop identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 NEW.lift_count := OLD.lift_count;
 IF NEW.lifted_at IS NOT NULL AND NEW.lifted_at IS DISTINCT FROM OLD.lifted_at THEN
  IF OLD.lifted_at IS NOT NULL OR OLD.reason_code <> 'SAFETY_REVISION_ADVANCED' OR NEW.resolution IS NOT NULL
     OR EXISTS (SELECT 1 FROM medication_release_handovers h WHERE h.tenant_id = OLD.tenant_id AND h.ticket_id = OLD.ticket_id) THEN
   RAISE EXCEPTION 'this stop is not lifted by a new check' USING ERRCODE = '23514';
  END IF;
  NEW.lift_count := OLD.lift_count + 1;
 END IF;
 RETURN NEW;
END
$guard$;
-- The body is V063's, and a lifted stop is raised again. Event numbers: a stop has 3, 5, 7 and so on, a lift has 4, 6 and so on.
CREATE OR REPLACE FUNCTION medication_stop_on_safety_advance() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE t record;
BEGIN
 FOR t IN SELECT k.ticket_id, k.dispense_id, k.order_id, k.facility_id, s.ticket_id IS NOT NULL AS known, COALESCE(s.lift_count, 0) AS lifts FROM medication_release_tickets k
   JOIN medication_release_decisions d ON d.tenant_id = k.tenant_id AND d.ticket_id = k.ticket_id AND d.decision = 'AUTHORIZED_FOR_HANDOVER'
   LEFT JOIN medication_release_stops s ON s.tenant_id = k.tenant_id AND s.ticket_id = k.ticket_id
   WHERE k.tenant_id = NEW.tenant_id AND k.patient_id = NEW.patient_id
     AND NOT EXISTS (SELECT 1 FROM medication_release_handovers h WHERE h.tenant_id = k.tenant_id AND h.ticket_id = k.ticket_id)
     AND (s.ticket_id IS NULL OR (s.lifted_at IS NOT NULL AND s.resolution IS NULL))
 LOOP
  IF t.known THEN
   UPDATE medication_release_stops SET lifted_at = NULL, reason_code = 'SAFETY_REVISION_ADVANCED', requested_by = NEW.actor_id, requested_at = transaction_timestamp()
    WHERE tenant_id = NEW.tenant_id AND ticket_id = t.ticket_id;
  ELSE
   INSERT INTO medication_release_stops (tenant_id, facility_id, ticket_id, order_id, reason_code, requested_by) VALUES (NEW.tenant_id, t.facility_id, t.ticket_id, t.order_id, 'SAFETY_REVISION_ADVANCED', NEW.actor_id);
  END IF;
  INSERT INTO clinical_outbox (tenant_id, facility_id, event_id, aggregate_type, aggregate_id, aggregate_revision, event_type, schema_version, correlation_id, payload)
  VALUES (NEW.tenant_id, t.facility_id, gen_random_uuid(), 'medication_release', t.ticket_id, 3 + 2 * t.lifts, 'medication.release.stop_requested', 1, NEW.command_id,
          jsonb_build_object('ticketId', t.ticket_id, 'dispenseId', t.dispense_id, 'orderId', t.order_id, 'reasonCode', 'SAFETY_REVISION_ADVANCED'));
 END LOOP;
 RETURN NULL;
END
$guard$;
COMMIT;
