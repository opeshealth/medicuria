-- MEDICURIA M13 V1588 (additive): a medicine a department received leaves the pharmacy's stock once, and comes back once when it is sent back.
-- operations-core tells the pharmacy of each receipt and each return of a department (its outbox, events STOCK_MEDICINE_SUPPLIED and STOCK_MEDICINE_SENT_BACK).
--  1. department_supplies: one row for each such event; its id is the event's, so a repeated message changes nothing. Where the medicine, its unit and enough
--     stock are certain the row is SETTLED at once. Otherwise it waits (TO_SETTLE) with its reason until a pharmacist names the batches (PROPOSED) and another
--     person agrees (SETTLED). Nothing the department received is ever lost, and the stock never goes below zero.
--  2. stock_ledger: the entries DEPT_SUPPLY (down) and DEPT_RETURN (up), the only way such a row moves stock.
-- What the database holds by itself, whatever the service sends:
--  * a medicine that is or ever was controlled is never settled by the system or by one person: the second person is the witness (V1582, batch_needs_two);
--  * one person settles the others alone only where the hospital's rule STOCK says so; the rule in force is stamped on the row;
--  * the entries of a row add up to the quantity it was settled for, never more than the department received or sent back, and nothing is added afterwards;
--  * nothing leaves from a quarantine place; what comes back enters one when the hospital wants that, and always when the batch is out of use or out of date.
-- Undo: undo/U1588__m13_medicines_supplied_to_departments.sql.
BEGIN;
CREATE TABLE medicuria_pharmacy.department_supplies(
 supply_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 kind varchar(6) NOT NULL CHECK(kind IN ('SUPPLY','RETURN')),
 unit_code varchar(32) NOT NULL CHECK(unit_code ~ '^[A-Z0-9_]{2,32}$'),
 product_code varchar(160),
 medicine_name varchar(240) NOT NULL CHECK(length(btrim(medicine_name)) >= 1),
 unit varchar(40),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 reference varchar(40),
 return_to varchar(10) CHECK(return_to IN ('QUARANTINE','COUNT')),
 told_by uuid,
 occurred_at timestamptz NOT NULL,
 request_hash char(64) NOT NULL,
 state varchar(10) NOT NULL DEFAULT 'TO_SETTLE' CHECK(state IN ('TO_SETTLE','PROPOSED','SETTLED')),
 wait_reason varchar(30) CHECK(wait_reason IN ('NEW','LIST_UNREAD','MEDICINE_UNKNOWN','UNIT_UNCLEAR','NOT_ENOUGH','CONTROLLED','BATCH_NOT_KNOWN','TO_COUNT')),
 proposal jsonb CHECK(jsonb_typeof(proposal) = 'array'),
 note varchar(400),
 proposed_by uuid,
 proposed_at timestamptz,
 settled_by uuid,
 settled_at timestamptz,
 settled_quantity numeric(18,4) CHECK(settled_quantity >= 0 AND settled_quantity <= quantity),
 single_person_allowed boolean,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,supply_id),
 CHECK((kind = 'RETURN') = (return_to IS NOT NULL)),
 CHECK((state = 'SETTLED') = (settled_by IS NOT NULL) AND (settled_by IS NULL) = (settled_at IS NULL) AND (settled_by IS NULL) = (settled_quantity IS NULL)),
 CHECK((state = 'PROPOSED' AND proposed_by IS NOT NULL) OR state = 'SETTLED' OR (state = 'TO_SETTLE' AND proposed_by IS NULL)),
 CHECK((proposed_by IS NULL) = (proposed_at IS NULL) AND (proposed_by IS NULL) = (proposal IS NULL)),
 -- What is not taken from, or put back into, the pharmacy's stock is explained.
 CHECK(settled_quantity IS NULL OR settled_quantity = quantity OR length(btrim(coalesce(note,''))) >= 5),
 CONSTRAINT department_supplies_second_person CHECK(settled_by IS NULL OR proposed_by IS NULL OR settled_by <> proposed_by OR single_person_allowed IS TRUE)
);
CREATE INDEX department_supplies_open ON medicuria_pharmacy.department_supplies(cell_id,facility_id,occurred_at) WHERE state <> 'SETTLED';
CREATE INDEX department_supplies_unit ON medicuria_pharmacy.department_supplies(cell_id,facility_id,unit_code);

CREATE FUNCTION medicuria_pharmacy.guard_department_supply() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a department supply is never deleted' USING ERRCODE = '42501'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.state <> 'TO_SETTLE' THEN RAISE EXCEPTION 'a department supply starts open' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state = 'SETTLED' THEN RAISE EXCEPTION 'a settled department supply is never changed' USING ERRCODE = '42501'; END IF;
 IF (NEW.supply_id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.unit_code,NEW.product_code,NEW.medicine_name,NEW.unit,NEW.quantity,NEW.reference,NEW.return_to,NEW.told_by,NEW.occurred_at,NEW.request_hash,NEW.received_at)
    IS DISTINCT FROM (OLD.supply_id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.unit_code,OLD.product_code,OLD.medicine_name,OLD.unit,OLD.quantity,OLD.reference,OLD.return_to,OLD.told_by,OLD.occurred_at,OLD.request_hash,OLD.received_at) THEN
  RAISE EXCEPTION 'what the department said is never changed' USING ERRCODE = '42501';
 END IF;
 IF NEW.state = 'SETTLED' AND NEW.proposed_by IS NOT NULL THEN
  IF OLD.state <> 'PROPOSED' OR (NEW.proposed_by,NEW.proposal) IS DISTINCT FROM (OLD.proposed_by,OLD.proposal) THEN
   RAISE EXCEPTION 'only what was proposed is settled' USING ERRCODE = '23514';
  END IF;
  -- A proposal that names no batch says nothing about the medicine, so it always needs somebody else. So does a line without a medicine code, and one
  -- whose own medicine is or was controlled, whatever batch was named.
  NEW.single_person_allowed := jsonb_array_length(NEW.proposal) > 0 AND NEW.product_code IS NOT NULL
   AND NOT medicuria_pharmacy.medicine_needs_two(NEW.cell_id,NEW.facility_id,NEW.product_code)
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.proposal) p WHERE medicuria_pharmacy.batch_needs_two(NEW.cell_id,NEW.facility_id,(p->>'batchId')::uuid))
   AND NOT medicuria_pharmacy.second_person_required(NEW.cell_id,NEW.facility_id,'STOCK');
 ELSE NEW.single_person_allowed := NULL;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER department_supplies_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_pharmacy.department_supplies
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_department_supply();

ALTER TABLE medicuria_pharmacy.stock_ledger
 ADD COLUMN department_supply_id uuid,
 ADD CONSTRAINT stock_ledger_department_supply_fk FOREIGN KEY(cell_id,facility_id,department_supply_id) REFERENCES medicuria_pharmacy.department_supplies(cell_id,facility_id,supply_id),
 ADD CONSTRAINT stock_ledger_department_supply_link CHECK((entry_type IN ('DEPT_SUPPLY','DEPT_RETURN')) = (department_supply_id IS NOT NULL)),
 DROP CONSTRAINT stock_ledger_entry_shape,
 ADD CONSTRAINT stock_ledger_entry_shape CHECK(
   (entry_type IN ('RECEIPT','RETURN','ADJUST_IN','TRANSFER_IN','SALE_RETURN','DEPT_RETURN') AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (entry_type IN ('ADJUST_OUT','TRANSFER_OUT','WARD_USE','COUNTER_SALE','DEPT_SUPPLY') AND on_hand_delta < 0 AND reserved_delta = 0)
    OR (entry_type = 'RESERVE' AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (entry_type = 'UNRESERVE' AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (entry_type = 'DISPENSE' AND on_hand_delta < 0 AND reserved_delta = on_hand_delta));
CREATE INDEX stock_ledger_department_supply ON medicuria_pharmacy.stock_ledger(cell_id,facility_id,department_supply_id) WHERE department_supply_id IS NOT NULL;

CREATE FUNCTION medicuria_pharmacy.guard_ledger_department_supply() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE d medicuria_pharmacy.department_supplies%ROWTYPE; booked numeric; usable boolean; apart boolean;
BEGIN
 SELECT * INTO d FROM medicuria_pharmacy.department_supplies WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND supply_id = NEW.department_supply_id;
 IF NOT FOUND OR d.state <> 'SETTLED' OR d.kind <> (CASE NEW.entry_type WHEN 'DEPT_SUPPLY' THEN 'SUPPLY' ELSE 'RETURN' END) THEN
  RAISE EXCEPTION 'a department supply moves stock only when it is settled' USING ERRCODE = '23514';
 END IF;
 IF d.proposed_by IS NULL AND medicuria_pharmacy.batch_needs_two(NEW.cell_id,NEW.facility_id,NEW.batch_id) THEN
  RAISE EXCEPTION 'a controlled medicine is settled by two people' USING ERRCODE = '23514';
 END IF;
 IF d.proposed_by IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d.proposal) p WHERE (p->>'batchId')::uuid = NEW.batch_id
   AND p->>'locationCode' = NEW.location_code AND (p->>'quantity')::numeric = abs(NEW.on_hand_delta)) THEN
  RAISE EXCEPTION 'only what was proposed is settled' USING ERRCODE = '23514';
 END IF;
 SELECT coalesce(sum(abs(e.on_hand_delta)),0) INTO booked FROM medicuria_pharmacy.stock_ledger e
  WHERE e.cell_id = NEW.cell_id AND e.facility_id = NEW.facility_id AND e.department_supply_id = NEW.department_supply_id;
 IF booked + abs(NEW.on_hand_delta) > d.settled_quantity THEN RAISE EXCEPTION 'more than was settled' USING ERRCODE = '23514'; END IF;
 apart := medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code);
 IF NEW.entry_type = 'DEPT_SUPPLY' THEN
  IF apart THEN RAISE EXCEPTION 'nothing is given from a quarantine place' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT b.status = 'ACTIVE' AND b.expiry_date > current_date INTO usable FROM medicuria_pharmacy.batches b
  WHERE b.cell_id = NEW.cell_id AND b.facility_id = NEW.facility_id AND b.batch_id = NEW.batch_id;
 IF NOT apart AND (d.return_to = 'QUARANTINE' OR usable IS NOT TRUE) THEN
  RAISE EXCEPTION 'this medicine comes back to a quarantine place only' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_ledger_department_supply_guard BEFORE INSERT ON medicuria_pharmacy.stock_ledger
 FOR EACH ROW WHEN (NEW.department_supply_id IS NOT NULL) EXECUTE FUNCTION medicuria_pharmacy.guard_ledger_department_supply();

-- At the end of the transaction the entries are exactly what the row says.
CREATE FUNCTION medicuria_pharmacy.guard_department_supply_complete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.settled_quantity <> (SELECT coalesce(sum(abs(e.on_hand_delta)),0) FROM medicuria_pharmacy.stock_ledger e
   WHERE e.cell_id = NEW.cell_id AND e.facility_id = NEW.facility_id AND e.department_supply_id = NEW.supply_id) THEN
  RAISE EXCEPTION 'a department supply is settled with its stock entries' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER department_supplies_complete AFTER UPDATE ON medicuria_pharmacy.department_supplies DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (NEW.state = 'SETTLED') EXECUTE FUNCTION medicuria_pharmacy.guard_department_supply_complete();

-- The new table joins the M39 cell write fence, as the tables of V1586 did. Idempotent.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
