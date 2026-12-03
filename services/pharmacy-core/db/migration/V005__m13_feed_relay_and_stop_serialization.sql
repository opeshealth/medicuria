-- M13 (GATED BUILD, Issue #71). Two things: durable state of the M08 feed relay, and database enforcement that a stop request and a handover serialize.
-- The relay reads clinical_outbox and delivers to /feed/orders and /feed/stop-requests. It holds identifiers, statuses and counters only, never a source payload or patient data.
BEGIN;

CREATE TABLE medicuria_pharmacy.feed_relay_cursors(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 captured_until timestamptz,
 last_capture_at timestamptz,
 last_capture_error varchar(64),
 PRIMARY KEY(cell_id,facility_id)
);

CREATE TABLE medicuria_pharmacy.feed_deliveries(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 source_event_id uuid NOT NULL,
 kind varchar(10) NOT NULL CHECK(kind IN ('ORDER','STOP')),
 order_ref uuid,
 order_version bigint,
 dispense_id uuid,
 occurred_at timestamptz NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','BLOCKED','DELIVERED','SKIPPED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts >= 0),
 next_attempt_at timestamptz,
 last_error varchar(64),
 lease_owner uuid,
 lease_until timestamptz,
 captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,source_event_id),
 CHECK((lease_owner IS NULL) = (lease_until IS NULL)),
 CHECK(status <> 'PENDING' OR finished_at IS NULL)
);
CREATE INDEX feed_deliveries_due ON medicuria_pharmacy.feed_deliveries(cell_id,facility_id,occurred_at,source_event_id) WHERE status = 'PENDING';

-- A finished delivery is final, and the identity of a captured event never changes.
CREATE FUNCTION medicuria_pharmacy.guard_feed_delivery() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'feed deliveries are never deleted' USING ERRCODE = '42501'; END IF;
 IF OLD.status IN ('DELIVERED','SKIPPED') THEN RAISE EXCEPTION 'a finished feed delivery is final' USING ERRCODE = '23514'; END IF;
 IF (NEW.cell_id,NEW.facility_id,NEW.source_event_id,NEW.kind,NEW.order_ref,NEW.order_version,NEW.dispense_id,NEW.occurred_at)
    IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.source_event_id,OLD.kind,OLD.order_ref,OLD.order_version,OLD.dispense_id,OLD.occurred_at) THEN
  RAISE EXCEPTION 'a captured feed event is immutable' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER feed_deliveries_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.feed_deliveries
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_feed_delivery();

-- A stop and a handover take the same row lock, so one is always ordered first. Without FOR UPDATE this check read a snapshot that a concurrent stop had not yet committed;
-- the service already locks the row, and this makes the guarantee hold in the database for any writer.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_handover() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE d medicuria_pharmacy.dispenses%ROWTYPE;
BEGIN
 SELECT * INTO d FROM medicuria_pharmacy.dispenses WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND dispense_id = NEW.dispense_id FOR UPDATE;
 IF NOT FOUND OR d.quantity <> NEW.quantity THEN RAISE EXCEPTION 'handover quantity must equal the reserved quantity' USING ERRCODE = '23514'; END IF;
 IF NEW.source = 'NORMAL' THEN
  IF d.stop_requested THEN RAISE EXCEPTION 'handover is refused after a stop request' USING ERRCODE = '23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.release_decisions r
    WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.dispense_id = NEW.dispense_id AND r.outcome = 'AUTHORIZED') THEN
   RAISE EXCEPTION 'handover needs a durable AUTHORIZED release decision' USING ERRCODE = '23514';
  END IF;
  IF d.witness_required AND NEW.witness_id IS NULL THEN RAISE EXCEPTION 'this product requires an independent witness' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;

-- The body is V004's, with the AUTHORIZED -> HANDED_OVER refusal added. Reconciliation goes AUTHORIZED -> RECONCILED or RESERVATION_RELEASED and is unaffected.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_dispense() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'dispenses are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.dispense_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.order_version,NEW.patient_ref,NEW.product_code,NEW.batch_id,NEW.location_code,NEW.quantity,NEW.unit,NEW.unit_system,NEW.unit_code,NEW.substitution_id,NEW.control_config_id,NEW.witness_required,NEW.reservation_digest,NEW.reserved_by)
    IS DISTINCT FROM (OLD.dispense_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.order_version,OLD.patient_ref,OLD.product_code,OLD.batch_id,OLD.location_code,OLD.quantity,OLD.unit,OLD.unit_system,OLD.unit_code,OLD.substitution_id,OLD.control_config_id,OLD.witness_required,OLD.reservation_digest,OLD.reserved_by) THEN
  RAISE EXCEPTION 'the reserved dispense is immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.stop_requested AND NOT NEW.stop_requested THEN RAISE EXCEPTION 'a stop request cannot be withdrawn here' USING ERRCODE = '23514'; END IF;
 IF NEW.status <> OLD.status AND NOT ((OLD.status,NEW.status) IN (
   ('RESERVED','RELEASE_REQUESTED'),('RELEASE_REQUESTED','PREPARED'),('PREPARED','CONSUME_PENDING'),
   ('CONSUME_PENDING','AUTHORIZED'),('CONSUME_PENDING','DENIED'),('AUTHORIZED','HANDED_OVER'),('HANDED_OVER','RECONCILED'),
   ('RESERVED','RESERVATION_RELEASED'),('RELEASE_REQUESTED','RESERVATION_RELEASED'),('PREPARED','RESERVATION_RELEASED'),('DENIED','RESERVATION_RELEASED'),
   ('CONSUME_PENDING','RECONCILED'),('CONSUME_PENDING','RESERVATION_RELEASED'),('AUTHORIZED','RECONCILED'),('AUTHORIZED','RESERVATION_RELEASED'))) THEN
  RAISE EXCEPTION 'invalid dispense transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'AUTHORIZED' AND NEW.status = 'HANDED_OVER' AND (OLD.stop_requested OR NEW.stop_requested) THEN
  RAISE EXCEPTION 'handover is refused after a stop request' USING ERRCODE = '23514';
 END IF;
 IF NEW.status <> OLD.status THEN NEW.status_changed_at := clock_timestamp(); ELSE NEW.status_changed_at := OLD.status_changed_at; END IF;
 RETURN NEW;
END $f$;

COMMIT;
