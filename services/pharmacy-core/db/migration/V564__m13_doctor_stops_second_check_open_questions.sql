-- MEDICURIA M13 V564 (additive): hand-offs between the doctor and the pharmacy (05-H1, 05-H3, 05-H5).
--  1. order_feed.source_status: the prescriber's own word for a closed order (HELD, CANCELLED, DISCONTINUED, COMPLETED). NULL for older rows.
--  2. order_stops: the doctor stopped, held or cancelled a prescription the pharmacy still had to give. The queue shows it until a pharmacist
--     writes what was done (drawn drawer "Stop requested"), which also frees the reserved stock. A stop after the release decision stays a
--     dispense exception settled by two people, as before.
--  3. dispenses.second_person_required (stamped when the stock is reserved, from the hospital's setting DISPENSING / SECOND_CHECK_SCOPE; a
--     controlled medicine always needs it) and dispenses.release_checked_by: the database refuses the preparer as the second person.
--  4. An index for the open questions list the doctor's page reads.
-- Grants and policies are in runtime-authority R008. No row is changed.
BEGIN;

ALTER TABLE medicuria_pharmacy.order_feed
 ADD COLUMN source_status varchar(20) CHECK(source_status IS NULL OR source_status ~ '^[A-Z_]{1,20}$');

CREATE TABLE medicuria_pharmacy.order_stops(
 stop_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 order_version bigint NOT NULL CHECK(order_version >= 1),
 source_status varchar(20),
 source_event_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('OPEN','CONFIRMED','WITHDRAWN')),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 what_was_done varchar(1000),
 closed_by uuid,
 closed_at timestamptz,
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,stop_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref),
 CHECK((status = 'OPEN') = (closed_by IS NULL AND closed_at IS NULL)),
 CHECK((status = 'CONFIRMED') = (what_was_done IS NOT NULL)),
 CHECK(what_was_done IS NULL OR length(btrim(what_was_done)) >= 3)
);
CREATE UNIQUE INDEX order_stop_one_open ON medicuria_pharmacy.order_stops(cell_id,facility_id,order_ref) WHERE status = 'OPEN';
CREATE INDEX order_stops_order ON medicuria_pharmacy.order_stops(cell_id,facility_id,order_ref,received_at DESC);
CREATE FUNCTION medicuria_pharmacy.guard_order_stop() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'order stops are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.stop_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.order_version,NEW.source_status,NEW.source_event_id,NEW.received_at)
    IS DISTINCT FROM (OLD.stop_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.order_version,OLD.source_status,OLD.source_event_id,OLD.received_at) THEN
  RAISE EXCEPTION 'a stop, as received, is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status <> 'OPEN' OR NEW.status NOT IN ('CONFIRMED','WITHDRAWN') THEN
  RAISE EXCEPTION 'invalid stop transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER order_stops_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.order_stops
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_order_stop();

ALTER TABLE medicuria_pharmacy.dispenses
 ADD COLUMN second_person_required boolean NOT NULL DEFAULT false,
 ADD COLUMN release_checked_by uuid,
 ADD CONSTRAINT dispenses_second_person_differs CHECK(NOT second_person_required OR release_checked_by IS NULL OR release_checked_by IS DISTINCT FROM prepared_by);

-- The body is V005's, with the second person added: the stamped rule is immutable, the checker is written once, and a dispense that needs a
-- second person cannot go to the release decision without one.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_dispense() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'dispenses are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.dispense_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.order_version,NEW.patient_ref,NEW.product_code,NEW.batch_id,NEW.location_code,NEW.quantity,NEW.unit,NEW.unit_system,NEW.unit_code,NEW.substitution_id,NEW.control_config_id,NEW.witness_required,NEW.second_person_required,NEW.reservation_digest,NEW.reserved_by)
    IS DISTINCT FROM (OLD.dispense_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.order_version,OLD.patient_ref,OLD.product_code,OLD.batch_id,OLD.location_code,OLD.quantity,OLD.unit,OLD.unit_system,OLD.unit_code,OLD.substitution_id,OLD.control_config_id,OLD.witness_required,OLD.second_person_required,OLD.reservation_digest,OLD.reserved_by) THEN
  RAISE EXCEPTION 'the reserved dispense is immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.release_checked_by IS NOT NULL AND NEW.release_checked_by IS DISTINCT FROM OLD.release_checked_by THEN
  RAISE EXCEPTION 'the second person is recorded once' USING ERRCODE = '42501';
 END IF;
 IF OLD.stop_requested AND NOT NEW.stop_requested THEN RAISE EXCEPTION 'a stop request cannot be withdrawn here' USING ERRCODE = '23514'; END IF;
 IF NEW.status <> OLD.status AND NOT ((OLD.status,NEW.status) IN (
   ('RESERVED','RELEASE_REQUESTED'),('RELEASE_REQUESTED','PREPARED'),('PREPARED','CONSUME_PENDING'),
   ('CONSUME_PENDING','AUTHORIZED'),('CONSUME_PENDING','DENIED'),('AUTHORIZED','HANDED_OVER'),('HANDED_OVER','RECONCILED'),
   ('RESERVED','RESERVATION_RELEASED'),('RELEASE_REQUESTED','RESERVATION_RELEASED'),('PREPARED','RESERVATION_RELEASED'),('DENIED','RESERVATION_RELEASED'),
   ('CONSUME_PENDING','RECONCILED'),('CONSUME_PENDING','RESERVATION_RELEASED'),('AUTHORIZED','RECONCILED'),('AUTHORIZED','RESERVATION_RELEASED'))) THEN
  RAISE EXCEPTION 'invalid dispense transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'PREPARED' AND NEW.status = 'CONSUME_PENDING' AND NEW.second_person_required AND NEW.release_checked_by IS NULL THEN
  RAISE EXCEPTION 'the release needs a second person' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'AUTHORIZED' AND NEW.status = 'HANDED_OVER' AND (OLD.stop_requested OR NEW.stop_requested) THEN
  RAISE EXCEPTION 'handover is refused after a stop request' USING ERRCODE = '23514';
 END IF;
 IF NEW.status <> OLD.status THEN NEW.status_changed_at := clock_timestamp(); ELSE NEW.status_changed_at := OLD.status_changed_at; END IF;
 RETURN NEW;
END $f$;

CREATE INDEX order_questions_open ON medicuria_pharmacy.order_questions(cell_id,facility_id,asked_at DESC) WHERE status = 'OPEN';

-- The new table joins the M39 cell write fence, as V560 did for the earlier ones. Idempotent.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
