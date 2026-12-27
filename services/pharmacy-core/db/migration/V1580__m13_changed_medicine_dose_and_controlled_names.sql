-- MEDICURIA M13 V1580 (additive) - a changed medicine has its own dose and quantity, and a controlled name is always treated as controlled.
--  1. substitution_approvals: the dose the patient takes of the new medicine, how much of it is given in all, and its name. Until now a change of 500 mg to
--     1000 mg kept the prescribed dose and number. Changes asked before this file have no dose: they are read as before, and supplied only after being asked again.
--  2. dispenses.covers_quantity: how much of the prescribed quantity a supply of a changed medicine covers (5 tablets of 1000 mg cover 10 of 500 mg). Empty: its own quantity.
--  3. dispenses.controlled_by_name: the name was on the fixed controlled list when the stock was reserved, whatever the hospital's rule said.
-- No row is changed or deleted. No new grant: the grants and the scope policies of R001 and R002 cover the whole tables. Apply clinical-core V1515 and its service first.
-- Undo: undo/U1580__m13_changed_medicine_dose_and_controlled_names.sql
BEGIN;
ALTER TABLE medicuria_pharmacy.substitution_approvals
 ADD COLUMN new_dose_value numeric(18,4),
 ADD COLUMN new_dose_unit_code varchar(20),
 ADD COLUMN new_quantity numeric(18,4),
 ADD COLUMN substitute_name varchar(300),
 ADD CONSTRAINT substitution_new_dose_complete CHECK(
  (new_dose_value IS NULL AND new_dose_unit_code IS NULL AND new_quantity IS NULL AND substitute_name IS NULL)
  OR (new_dose_value > 0 AND new_quantity > 0 AND length(btrim(new_dose_unit_code)) >= 1 AND length(btrim(substitute_name)) >= 1) IS TRUE);
ALTER TABLE medicuria_pharmacy.dispenses
 ADD COLUMN covers_quantity numeric(18,4) CHECK(covers_quantity > 0),
 ADD COLUMN controlled_by_name boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT dispenses_covers_only_a_change CHECK(covers_quantity IS NULL OR substitution_id IS NOT NULL),
 ADD CONSTRAINT dispenses_controlled_name_witness CHECK(NOT controlled_by_name OR (witness_required AND second_person_required));
-- The body is V003's, with the new dose, quantity and name: written once, with the request.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_substitution() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'substitutions are never deleted' USING ERRCODE = '42501'; END IF;
 IF OLD.status <> 'PROPOSED' OR NEW.status NOT IN ('APPROVED','REJECTED')
    OR (NEW.order_ref,NEW.order_version,NEW.original_product_code,NEW.substitute_product_code,NEW.reason,NEW.requested_by,NEW.new_dose_value,NEW.new_dose_unit_code,NEW.new_quantity,NEW.substitute_name)
       IS DISTINCT FROM (OLD.order_ref,OLD.order_version,OLD.original_product_code,OLD.substitute_product_code,OLD.reason,OLD.requested_by,OLD.new_dose_value,OLD.new_dose_unit_code,OLD.new_quantity,OLD.substitute_name) THEN
  RAISE EXCEPTION 'invalid substitution change' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
-- The body is V564's, with the two new columns among those that never change.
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
COMMIT;
