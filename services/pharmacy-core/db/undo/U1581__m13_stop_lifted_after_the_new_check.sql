-- Undo of V1581. Swap m13-feed-relay and pharmacy-core back first. It stops when a stop was already lifted: that record stays.
-- Run by a person, never by the migrator. The migrator's list (medicuria_migrator.applied) still names V1581 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.dispenses, medicuria_pharmacy.dispense_exceptions, medicuria_pharmacy.feed_deliveries IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid = 'medicuria_pharmacy.dispenses'::regclass AND attname = 'single_person_allowed' AND NOT attisdropped) THEN RAISE EXCEPTION 'run U1582 first'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.dispense_exceptions WHERE lifted_at IS NOT NULL) OR EXISTS(SELECT 1 FROM medicuria_pharmacy.feed_deliveries WHERE kind = 'LIFT') THEN
  RAISE EXCEPTION 'records of V1581 exist: keep it';
 END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_exception() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'exceptions are never deleted' USING ERRCODE = '42501'; END IF;
 IF NEW.status <> OLD.status AND NOT ((OLD.status,NEW.status) IN (('OPEN','PROPOSED'),('PROPOSED','RESOLVED'))) THEN
  RAISE EXCEPTION 'invalid exception transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_dispense() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'dispenses are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.dispense_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.order_version,NEW.patient_ref,NEW.product_code,NEW.batch_id,NEW.location_code,NEW.quantity,NEW.unit,NEW.unit_system,NEW.unit_code,NEW.substitution_id,NEW.control_config_id,NEW.witness_required,NEW.second_person_required,NEW.covers_quantity,NEW.controlled_by_name,NEW.reservation_digest,NEW.reserved_by)
    IS DISTINCT FROM (OLD.dispense_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.order_version,OLD.patient_ref,OLD.product_code,OLD.batch_id,OLD.location_code,OLD.quantity,OLD.unit,OLD.unit_system,OLD.unit_code,OLD.substitution_id,OLD.control_config_id,OLD.witness_required,OLD.second_person_required,OLD.covers_quantity,OLD.controlled_by_name,OLD.reservation_digest,OLD.reserved_by) THEN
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
ALTER TABLE medicuria_pharmacy.dispense_exceptions DROP CONSTRAINT dispense_exceptions_resolved_by_person_or_lift, DROP CONSTRAINT dispense_exceptions_open_without_proposal, DROP CONSTRAINT dispense_exceptions_lift, DROP COLUMN lifted_at,
 ADD CHECK((status = 'OPEN') = (proposed_by IS NULL)), ADD CHECK((status = 'RESOLVED') = (resolved_by IS NOT NULL));
ALTER TABLE medicuria_pharmacy.feed_deliveries DROP CONSTRAINT feed_deliveries_kind_check, ADD CONSTRAINT feed_deliveries_kind_check CHECK(kind IN ('ORDER','STOP'));
COMMIT;
