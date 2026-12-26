-- MEDICURIA U1516 - takes V1516 back. Run by a person, after the earlier clinical-core runs again. It stops when a stop was ever lifted: that history stays.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM medication_release_stops WHERE lift_count > 0) THEN RAISE EXCEPTION 'stops were lifted: keep V1516'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medication_stop_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a stop is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN RETURN NEW; END IF;
 IF OLD.resolution IS NOT NULL THEN RAISE EXCEPTION 'a stop resolution is set once' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.ticket_id,NEW.order_id,NEW.reason_code,NEW.requested_by,NEW.requested_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.ticket_id,OLD.order_id,OLD.reason_code,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'stop identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE OR REPLACE FUNCTION medication_stop_on_safety_advance() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE t record;
BEGIN
 FOR t IN SELECT k.ticket_id, k.dispense_id, k.order_id, k.facility_id FROM medication_release_tickets k
   JOIN medication_release_decisions d ON d.tenant_id = k.tenant_id AND d.ticket_id = k.ticket_id AND d.decision = 'AUTHORIZED_FOR_HANDOVER'
   WHERE k.tenant_id = NEW.tenant_id AND k.patient_id = NEW.patient_id
     AND NOT EXISTS (SELECT 1 FROM medication_release_handovers h WHERE h.tenant_id = k.tenant_id AND h.ticket_id = k.ticket_id)
     AND NOT EXISTS (SELECT 1 FROM medication_release_stops s WHERE s.tenant_id = k.tenant_id AND s.ticket_id = k.ticket_id)
 LOOP
  INSERT INTO medication_release_stops (tenant_id, facility_id, ticket_id, order_id, reason_code, requested_by) VALUES (NEW.tenant_id, t.facility_id, t.ticket_id, t.order_id, 'SAFETY_REVISION_ADVANCED', NEW.actor_id);
  INSERT INTO clinical_outbox (tenant_id, facility_id, event_id, aggregate_type, aggregate_id, aggregate_revision, event_type, schema_version, correlation_id, payload)
  VALUES (NEW.tenant_id, t.facility_id, gen_random_uuid(), 'medication_release', t.ticket_id, 3, 'medication.release.stop_requested', 1, NEW.command_id,
          jsonb_build_object('ticketId', t.ticket_id, 'dispenseId', t.dispense_id, 'orderId', t.order_id, 'reasonCode', 'SAFETY_REVISION_ADVANCED'));
 END LOOP;
 RETURN NULL;
END
$guard$;
REVOKE UPDATE (lifted_at,reason_code,requested_by,requested_at) ON medication_release_stops FROM medicuria_clinical_runtime;
ALTER TABLE medication_release_stops DROP COLUMN lifted_at, DROP COLUMN lift_count;
COMMIT;
