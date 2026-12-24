-- MEDICURIA M13 V570 (additive): a prescription is followed until it is fully supplied, and every other ending is written down.
--  1. order_feed.supplied_at: when the whole quantity was handed over. The waiting list reads only what is not supplied yet.
--  2. not_supplied_records: the patient bought it outside, refused, had no money... (reason code from the setting NOT_SUPPLIED_REASONS). Added only.
--  3. dispenses.not_given_by and the m08_not_given_* times: a released supply that never left the pharmacy, and whether the prescribing service knows.
--  4. given_in_error_records: the medicine was handed to the wrong person. Added only; the hand-over itself stays as it was written.
--     dispenses.given_in_error_at is read by the cashier's list of bills to correct.
--  5. substitution_approvals.single_person_allowed: stamped from the setting SUBSTITUTION_SECOND_PERSON when the change is proposed.
--  6. stock_count_lines.moved_since_start: what left or entered the shelf between the start of the count and its submission.
--  7. movement_requests: the supply a return comes from, and whether it goes back to stock or is destroyed.
--  8. handovers: who collected the medicine when it is not the patient; stamped from the setting RECIPIENT_NAME_REQUIRED.
--  9. ward_stock_uses: a dose taken from ward stock or the night cupboard lowers that place (ledger entry WARD_USE).
-- Grants and policies are in runtime-authority R010. No stored row is changed. Rollback: an older service ignores all of it.
BEGIN;

-- 1 ---------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_pharmacy.order_feed ADD COLUMN supplied_at timestamptz;
CREATE INDEX order_feed_to_supply ON medicuria_pharmacy.order_feed(cell_id,facility_id,updated_at DESC) WHERE status = 'ACTIVE' AND supplied_at IS NULL;

-- 2 ---------------------------------------------------------------------------------------------------------------
CREATE TABLE medicuria_pharmacy.not_supplied_records(
 record_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 order_version bigint NOT NULL CHECK(order_version >= 1),
 patient_ref uuid NOT NULL,
 reason_code varchar(40) NOT NULL CHECK(reason_code ~ '^[A-Z0-9_.-]{1,40}$'),
 note varchar(400),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,record_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref)
);
CREATE INDEX not_supplied_order ON medicuria_pharmacy.not_supplied_records(cell_id,facility_id,order_ref,recorded_at DESC);
CREATE TRIGGER not_supplied_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.not_supplied_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- 3 ---------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_pharmacy.dispenses
 ADD COLUMN not_given_by uuid,
 ADD COLUMN m08_not_given_attempted_at timestamptz,
 ADD COLUMN m08_not_given_confirmed_at timestamptz,
 ADD COLUMN given_in_error_at timestamptz,
 ADD COLUMN m08_given_in_error_confirmed_at timestamptz,
 ADD CONSTRAINT dispenses_not_given CHECK(not_given_by IS NULL OR status = 'RESERVATION_RELEASED'),
 ADD CONSTRAINT dispenses_not_given_told CHECK(not_given_by IS NOT NULL OR (m08_not_given_attempted_at IS NULL AND m08_not_given_confirmed_at IS NULL)),
 ADD CONSTRAINT dispenses_given_in_error CHECK(given_in_error_at IS NULL OR status IN ('HANDED_OVER','RECONCILED'));
CREATE INDEX dispenses_not_given_to_tell ON medicuria_pharmacy.dispenses(cell_id,facility_id,order_ref) WHERE not_given_by IS NOT NULL AND m08_not_given_confirmed_at IS NULL;

-- 4 ---------------------------------------------------------------------------------------------------------------
CREATE TABLE medicuria_pharmacy.given_in_error_records(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dispense_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 reason varchar(1000) NOT NULL CHECK(length(btrim(reason)) >= 3),
 received_by varchar(200) NOT NULL CHECK(length(btrim(received_by)) >= 2),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,dispense_id),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref)
);
CREATE INDEX given_in_error_order ON medicuria_pharmacy.given_in_error_records(cell_id,facility_id,order_ref);
CREATE FUNCTION medicuria_pharmacy.guard_given_in_error() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE d medicuria_pharmacy.dispenses%ROWTYPE;
BEGIN
 SELECT * INTO d FROM medicuria_pharmacy.dispenses WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND dispense_id = NEW.dispense_id FOR UPDATE;
 IF NOT FOUND OR d.status NOT IN ('HANDED_OVER','RECONCILED') THEN RAISE EXCEPTION 'only a medicine that was handed over can be recorded as given in error' USING ERRCODE = '23514'; END IF;
 IF (NEW.order_ref,NEW.patient_ref,NEW.quantity) IS DISTINCT FROM (d.order_ref,d.patient_ref,d.quantity) THEN
  RAISE EXCEPTION 'the record names another supply' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER given_in_error_guard BEFORE INSERT ON medicuria_pharmacy.given_in_error_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_given_in_error();
CREATE TRIGGER given_in_error_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.given_in_error_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();
-- The mark on the supply is set once, and never without its record.
CREATE FUNCTION medicuria_pharmacy.guard_given_in_error_mark() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.given_in_error_at IS NOT DISTINCT FROM OLD.given_in_error_at THEN RETURN NEW; END IF;
 IF OLD.given_in_error_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.given_in_error_records r
   WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.dispense_id = NEW.dispense_id) THEN
  RAISE EXCEPTION 'given in error is recorded once, with its reason' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dispenses_given_in_error_guard BEFORE UPDATE OF given_in_error_at ON medicuria_pharmacy.dispenses
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_given_in_error_mark();

-- 5 ---------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_pharmacy.substitution_approvals ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
DO $person$
DECLARE c record; n integer := 0;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'medicuria_pharmacy.substitution_approvals'::regclass AND contype = 'c'
   AND pg_get_constraintdef(oid) LIKE '%decided_by <> requested_by%' LOOP
  EXECUTE format('ALTER TABLE medicuria_pharmacy.substitution_approvals DROP CONSTRAINT %I', c.conname);
  n := n + 1;
 END LOOP;
 IF n <> 1 THEN RAISE EXCEPTION 'expected one second-person rule on substitutions, found %', n; END IF;
END $person$;
ALTER TABLE medicuria_pharmacy.substitution_approvals ADD CONSTRAINT substitution_second_person
 CHECK(decided_by IS NULL OR decided_by <> requested_by OR single_person_allowed);
CREATE FUNCTION medicuria_pharmacy.guard_substitution_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed THEN
  RAISE EXCEPTION 'the rule stamped on a substitution is immutable' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER substitution_rule_guard BEFORE UPDATE ON medicuria_pharmacy.substitution_approvals
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_substitution_rule();

-- 6 ---------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_pharmacy.stock_count_lines ADD COLUMN moved_since_start numeric(18,4) NOT NULL DEFAULT 0;
-- The body is V010's; the difference is now counted minus (start value plus what moved since).
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_count_line() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'count lines are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.count_id,NEW.cell_id,NEW.facility_id,NEW.batch_id,NEW.location_code,NEW.product_code,NEW.batch_no,NEW.expiry_date,NEW.unit,NEW.expected_on_hand)
    IS DISTINCT FROM (OLD.count_id,OLD.cell_id,OLD.facility_id,OLD.batch_id,OLD.location_code,OLD.product_code,OLD.batch_no,OLD.expiry_date,OLD.unit,OLD.expected_on_hand) THEN
  RAISE EXCEPTION 'the frozen expected quantity is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.counted_on_hand IS NOT NULL AND (NEW.counted_on_hand,NEW.moved_since_start) IS DISTINCT FROM (OLD.counted_on_hand,OLD.moved_since_start) THEN
  RAISE EXCEPTION 'a counted quantity is recorded once' USING ERRCODE = '23514';
 END IF;
 IF NEW.variance IS NOT NULL AND NEW.counted_on_hand IS NOT NULL AND NEW.variance <> NEW.counted_on_hand - NEW.expected_on_hand - NEW.moved_since_start THEN
  RAISE EXCEPTION 'variance is counted minus expected, computed by the service' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;

-- 7 ---------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_pharmacy.movement_requests
 ADD COLUMN dispense_id uuid,
 ADD COLUMN return_outcome varchar(13),
 ADD CONSTRAINT movement_return_supply FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 ADD CONSTRAINT movement_return_shape CHECK((dispense_id IS NULL AND return_outcome IS NULL) OR (movement_type = 'RETURN' AND return_outcome IN ('BACK_TO_STOCK','DESTROY')));
CREATE INDEX movement_requests_supply ON medicuria_pharmacy.movement_requests(cell_id,facility_id,dispense_id) WHERE dispense_id IS NOT NULL;
CREATE FUNCTION medicuria_pharmacy.guard_movement_return() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE d medicuria_pharmacy.dispenses%ROWTYPE; back numeric;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF (NEW.dispense_id,NEW.return_outcome) IS DISTINCT FROM (OLD.dispense_id,OLD.return_outcome) THEN RAISE EXCEPTION 'movement requests are immutable' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.dispense_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO d FROM medicuria_pharmacy.dispenses WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND dispense_id = NEW.dispense_id FOR UPDATE;
 SELECT coalesce(sum(r.quantity),0) INTO back FROM medicuria_pharmacy.movement_requests r
  WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.dispense_id = NEW.dispense_id AND r.status <> 'REJECTED';
 IF d.status NOT IN ('HANDED_OVER','RECONCILED') OR d.batch_id <> NEW.batch_id OR back + NEW.quantity > d.quantity THEN
  RAISE EXCEPTION 'a return cannot be more than what was given, from another batch' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER movement_return_guard BEFORE INSERT OR UPDATE ON medicuria_pharmacy.movement_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_movement_return();
-- What is to be destroyed never becomes usable stock.
CREATE FUNCTION medicuria_pharmacy.guard_ledger_destroyed() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.movement_id IS NOT NULL AND EXISTS(SELECT 1 FROM medicuria_pharmacy.movement_requests r
   WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.movement_id = NEW.movement_id AND r.return_outcome = 'DESTROY') THEN
  RAISE EXCEPTION 'a return to be destroyed never enters stock' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_ledger_destroyed_guard BEFORE INSERT ON medicuria_pharmacy.stock_ledger
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_ledger_destroyed();

-- 8 ---------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_pharmacy.handovers
 ADD COLUMN collected_by varchar(20) CHECK(collected_by IS NULL OR collected_by IN ('PATIENT','RELATIVE','WARD_STAFF')),
 ADD COLUMN recipient_name varchar(120) CHECK(recipient_name IS NULL OR length(btrim(recipient_name)) >= 2),
 ADD COLUMN recipient_phone varchar(40),
 ADD COLUMN recipient_name_required boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT handovers_recipient_named CHECK(NOT recipient_name_required OR recipient_name IS NOT NULL);

-- 9 ---------------------------------------------------------------------------------------------------------------
CREATE TABLE medicuria_pharmacy.ward_stock_uses(
 use_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dose_ref uuid NOT NULL,
 order_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 batch_id uuid NOT NULL,
 location_code varchar(40) NOT NULL CHECK(location_code ~ '^[A-Z0-9_.-]{1,40}$'),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 unit varchar(20) NOT NULL,
 taken_by uuid NOT NULL,
 taken_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,use_id),
 UNIQUE(cell_id,facility_id,dose_ref),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id)
);
CREATE INDEX ward_stock_uses_order ON medicuria_pharmacy.ward_stock_uses(cell_id,facility_id,order_ref);
CREATE INDEX ward_stock_uses_batch ON medicuria_pharmacy.ward_stock_uses(cell_id,facility_id,batch_id);
CREATE TRIGGER ward_stock_uses_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.ward_stock_uses
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();
ALTER TABLE medicuria_pharmacy.stock_ledger
 ADD COLUMN ward_use_id uuid,
 ADD CONSTRAINT stock_ledger_ward_use_fk FOREIGN KEY(cell_id,facility_id,ward_use_id) REFERENCES medicuria_pharmacy.ward_stock_uses(cell_id,facility_id,use_id),
 ADD CONSTRAINT stock_ledger_ward_use_link CHECK((entry_type = 'WARD_USE') = (ward_use_id IS NOT NULL)),
 DROP CONSTRAINT stock_ledger_entry_shape,
 ADD CONSTRAINT stock_ledger_entry_shape CHECK(
   (entry_type IN ('RECEIPT','RETURN','ADJUST_IN','TRANSFER_IN') AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (entry_type IN ('ADJUST_OUT','TRANSFER_OUT','WARD_USE') AND on_hand_delta < 0 AND reserved_delta = 0)
    OR (entry_type = 'RESERVE' AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (entry_type = 'UNRESERVE' AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (entry_type = 'DISPENSE' AND on_hand_delta < 0 AND reserved_delta = on_hand_delta));
CREATE UNIQUE INDEX stock_ledger_one_ward_use ON medicuria_pharmacy.stock_ledger(cell_id,facility_id,ward_use_id) WHERE ward_use_id IS NOT NULL;

-- The new tables join the M39 cell write fence, as V564 did for the earlier ones. Idempotent.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
