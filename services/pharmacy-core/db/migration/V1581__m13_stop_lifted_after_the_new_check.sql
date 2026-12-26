-- MEDICURIA M13 V1581 (additive) - the stop lifts by itself when the automatic re-check passes.
-- A new allergy, weight or result stops every supply that was released and not yet handed over. The prescribing service then checks the order again; when that
-- passes it now says so (clinical-core V1516), and the pharmacy closes the stop without two people having to settle it. Only a stop nobody has started to settle, of a
-- supply that is still waiting, is lifted. Every other stop, and the stop of a doctor, is settled by two people as before.
--  1. feed_deliveries.kind LIFT: order_version then holds the number of the stop it ends.
--  2. dispense_exceptions.lifted_at: closed by the new check, not by a person.
-- No row is changed. No new grant (R001, R002). Undo: undo/U1581__m13_stop_lifted_after_the_new_check.sql
BEGIN;
ALTER TABLE medicuria_pharmacy.feed_deliveries DROP CONSTRAINT feed_deliveries_kind_check,
 ADD CONSTRAINT feed_deliveries_kind_check CHECK(kind IN ('ORDER','STOP','LIFT'));
ALTER TABLE medicuria_pharmacy.dispense_exceptions ADD COLUMN lifted_at timestamptz;
DO $c$
DECLARE c text;
BEGIN
 -- The check of V003 has no name of its own, so it is found by what it checks. Exactly one, or nothing is changed.
 SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid = 'medicuria_pharmacy.dispense_exceptions'::regclass AND contype = 'c'
  AND pg_get_constraintdef(oid) LIKE '%RESOLVED%' AND pg_get_constraintdef(oid) LIKE '%resolved_by IS NOT NULL%';
 EXECUTE format('ALTER TABLE medicuria_pharmacy.dispense_exceptions DROP CONSTRAINT %I', c);
 SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid = 'medicuria_pharmacy.dispense_exceptions'::regclass AND contype = 'c'
  AND pg_get_constraintdef(oid) LIKE '%OPEN%' AND pg_get_constraintdef(oid) LIKE '%proposed_by IS NULL%';
 EXECUTE format('ALTER TABLE medicuria_pharmacy.dispense_exceptions DROP CONSTRAINT %I', c);
END $c$;
ALTER TABLE medicuria_pharmacy.dispense_exceptions
 ADD CONSTRAINT dispense_exceptions_resolved_by_person_or_lift CHECK((status = 'RESOLVED') = (resolved_by IS NOT NULL OR lifted_at IS NOT NULL)),
 ADD CONSTRAINT dispense_exceptions_open_without_proposal CHECK((status = 'OPEN' OR lifted_at IS NOT NULL) = (proposed_by IS NULL)),
 ADD CONSTRAINT dispense_exceptions_lift CHECK(lifted_at IS NULL OR (kind = 'STOP_REQUESTED' AND resolved_by IS NULL AND resolved_at IS NULL));
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_exception() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'exceptions are never deleted' USING ERRCODE = '42501'; END IF;
 IF NEW.lifted_at IS DISTINCT FROM OLD.lifted_at AND (OLD.lifted_at IS NOT NULL OR OLD.status <> 'OPEN' OR NEW.status <> 'RESOLVED') THEN
  RAISE EXCEPTION 'only an open stop is lifted, and once' USING ERRCODE = '23514';
 END IF;
 IF NEW.status <> OLD.status AND NOT ((OLD.status,NEW.status) IN (('OPEN','PROPOSED'),('PROPOSED','RESOLVED')) OR (OLD.status = 'OPEN' AND NEW.status = 'RESOLVED' AND NEW.lifted_at IS NOT NULL)) THEN
  RAISE EXCEPTION 'invalid exception transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
-- The body is V1580's, with one change: how a stop may end.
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
 -- A stop ends only by people, or (V1581) when the prescribing service checked the order again and lifted it: then its exception says so and none is open.
 IF OLD.stop_requested AND NOT NEW.stop_requested AND (NEW.status <> OLD.status OR OLD.status NOT IN ('CONSUME_PENDING','AUTHORIZED') OR OLD.m08_stop_confirmed_at IS NOT NULL
    OR EXISTS(SELECT 1 FROM medicuria_pharmacy.dispense_exceptions e WHERE e.cell_id = OLD.cell_id AND e.facility_id = OLD.facility_id AND e.dispense_id = OLD.dispense_id AND e.kind = 'STOP_REQUESTED' AND e.lifted_at IS NULL)
    OR NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.dispense_exceptions e WHERE e.cell_id = OLD.cell_id AND e.facility_id = OLD.facility_id AND e.dispense_id = OLD.dispense_id AND e.kind = 'STOP_REQUESTED' AND e.lifted_at IS NOT NULL)) THEN
  RAISE EXCEPTION 'a stop request cannot be withdrawn here' USING ERRCODE = '23514';
 END IF;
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
COMMIT;
