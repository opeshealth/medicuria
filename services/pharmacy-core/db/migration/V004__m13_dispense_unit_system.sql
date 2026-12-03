-- M13 exact units (GATED BUILD, Issue #71). M08 contract section 3 Quantity is {value, unitSystem, unitCode}, and a unit that differs from the order's dispense unit is refused.
-- quantity already holds the value. These columns hold the system and code that M08 supplies; M13 never defaults, infers or converts them, and ships no unit system.
-- Rows written before this migration stay NULL: they cannot be reserved or released, so they refuse rather than guess.
BEGIN;

ALTER TABLE medicuria_pharmacy.order_feed ADD COLUMN unit_system varchar(200), ADD COLUMN unit_code varchar(20);
ALTER TABLE medicuria_pharmacy.order_feed ADD CONSTRAINT order_feed_unit_pair CHECK((unit_system IS NULL) = (unit_code IS NULL));
ALTER TABLE medicuria_pharmacy.order_feed ADD CONSTRAINT order_feed_unit_is_code CHECK(unit_code IS NULL OR unit_code = unit);

ALTER TABLE medicuria_pharmacy.dispenses ADD COLUMN unit_system varchar(200), ADD COLUMN unit_code varchar(20);
ALTER TABLE medicuria_pharmacy.dispenses ADD CONSTRAINT dispenses_unit_pair CHECK((unit_system IS NULL) = (unit_code IS NULL));
ALTER TABLE medicuria_pharmacy.dispenses ADD CONSTRAINT dispenses_unit_is_code CHECK(unit_code IS NULL OR unit_code = unit);

-- The reserved dispense stays immutable, now including its unit. The body is V003's with the two columns added to the immutable set.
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
 IF NEW.status <> OLD.status THEN NEW.status_changed_at := clock_timestamp(); ELSE NEW.status_changed_at := OLD.status_changed_at; END IF;
 RETURN NEW;
END $f$;

COMMIT;
