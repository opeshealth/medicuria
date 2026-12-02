-- M13 medication stock (GATED BUILD, Issue #71). Immutable ledger; balances are written only by the ledger trigger.
-- Stock movements other than reserve/unreserve/dispense need an approved maker-checker request, enforced here as well as in the service.
BEGIN;

CREATE TABLE medicuria_pharmacy.batches(
 batch_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 batch_no varchar(60) NOT NULL CHECK(length(btrim(batch_no)) >= 1),
 expiry_date date NOT NULL,
 unit varchar(20) NOT NULL CHECK(unit ~ '^[A-Za-z0-9_.-]{1,20}$'),
 status varchar(12) NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','QUARANTINED','RECALLED')),
 status_reason varchar(200),
 quarantined_by uuid,
 quarantine_released_by uuid,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,batch_id),
 UNIQUE(cell_id,facility_id,product_code,batch_no),
 CHECK(quarantine_released_by IS NULL OR quarantine_released_by <> quarantined_by)
);
CREATE FUNCTION medicuria_pharmacy.guard_batch() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'batches are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.batch_id,NEW.cell_id,NEW.facility_id,NEW.product_code,NEW.batch_no,NEW.expiry_date,NEW.unit,NEW.created_by)
    IS DISTINCT FROM (OLD.batch_id,OLD.cell_id,OLD.facility_id,OLD.product_code,OLD.batch_no,OLD.expiry_date,OLD.unit,OLD.created_by) THEN
  RAISE EXCEPTION 'batch identity and expiry are immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.status = 'RECALLED' OR NOT ((OLD.status,NEW.status) IN (('ACTIVE','QUARANTINED'),('QUARANTINED','ACTIVE'),('ACTIVE','RECALLED'),('QUARANTINED','RECALLED'))) THEN
  RAISE EXCEPTION 'invalid batch transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'QUARANTINED' AND NEW.status = 'ACTIVE' AND NEW.quarantine_released_by IS NULL THEN
  RAISE EXCEPTION 'quarantine release needs an independent releaser' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER batches_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.batches
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_batch();

CREATE TABLE medicuria_pharmacy.movement_requests(
 movement_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 movement_type varchar(12) NOT NULL CHECK(movement_type IN ('RECEIPT','RETURN','ADJUST_IN','ADJUST_OUT')),
 batch_id uuid NOT NULL,
 location_code varchar(40) NOT NULL CHECK(location_code ~ '^[A-Z0-9_.-]{1,40}$'),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 source_ref varchar(120) NOT NULL CHECK(length(btrim(source_ref)) >= 1),
 reason_code varchar(40) NOT NULL,
 reason_config_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(400),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,movement_id),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id),
 FOREIGN KEY(cell_id,facility_id,reason_config_id) REFERENCES medicuria_pharmacy.governed_config_versions(cell_id,facility_id,config_id),
 CHECK(decided_by IS NULL OR decided_by <> proposed_by),
 CHECK((status = 'PROPOSED') = (decided_by IS NULL AND decided_at IS NULL))
);
CREATE FUNCTION medicuria_pharmacy.guard_movement() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'movement requests are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.movement_id,NEW.cell_id,NEW.facility_id,NEW.movement_type,NEW.batch_id,NEW.location_code,NEW.quantity,NEW.source_ref,NEW.reason_code,NEW.reason_config_id,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM (OLD.movement_id,OLD.cell_id,OLD.facility_id,OLD.movement_type,OLD.batch_id,OLD.location_code,OLD.quantity,OLD.source_ref,OLD.reason_code,OLD.reason_config_id,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'movement requests are immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.status <> 'PROPOSED' OR NEW.status NOT IN ('APPROVED','REJECTED') THEN
  RAISE EXCEPTION 'invalid movement transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER movement_requests_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.movement_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_movement();

CREATE TABLE medicuria_pharmacy.stock_balances(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 location_code varchar(40) NOT NULL,
 on_hand numeric(18,4) NOT NULL DEFAULT 0 CHECK(on_hand >= 0),
 reserved numeric(18,4) NOT NULL DEFAULT 0 CHECK(reserved >= 0),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,batch_id,location_code),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id),
 CHECK(reserved <= on_hand)
);
-- Only the ledger trigger (nesting depth 2) may write a balance.
CREATE FUNCTION medicuria_pharmacy.balances_from_ledger_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF pg_trigger_depth() < 2 THEN RAISE EXCEPTION 'stock balances are derived from the ledger' USING ERRCODE = '42501'; END IF;
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'stock balances are never deleted' USING ERRCODE = '42501'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_balances_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_pharmacy.stock_balances
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.balances_from_ledger_only();

CREATE TABLE medicuria_pharmacy.stock_ledger(
 entry_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 location_code varchar(40) NOT NULL,
 entry_type varchar(12) NOT NULL CHECK(entry_type IN ('RECEIPT','RETURN','ADJUST_IN','ADJUST_OUT','RESERVE','UNRESERVE','DISPENSE')),
 on_hand_delta numeric(18,4) NOT NULL,
 reserved_delta numeric(18,4) NOT NULL,
 movement_id uuid,
 dispense_id uuid,
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,entry_id),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id),
 FOREIGN KEY(cell_id,facility_id,movement_id) REFERENCES medicuria_pharmacy.movement_requests(cell_id,facility_id,movement_id),
 CHECK((entry_type IN ('RECEIPT','RETURN','ADJUST_IN') AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (entry_type = 'ADJUST_OUT' AND on_hand_delta < 0 AND reserved_delta = 0)
    OR (entry_type = 'RESERVE' AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (entry_type = 'UNRESERVE' AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (entry_type = 'DISPENSE' AND on_hand_delta < 0 AND reserved_delta = on_hand_delta)),
 CHECK((entry_type IN ('RECEIPT','RETURN','ADJUST_IN','ADJUST_OUT')) = (movement_id IS NOT NULL)),
 CHECK((entry_type IN ('RESERVE','UNRESERVE','DISPENSE')) = (dispense_id IS NOT NULL))
);
CREATE UNIQUE INDEX stock_ledger_one_entry_per_movement ON medicuria_pharmacy.stock_ledger(cell_id,facility_id,movement_id) WHERE movement_id IS NOT NULL;
CREATE UNIQUE INDEX stock_ledger_one_dispense_entry ON medicuria_pharmacy.stock_ledger(cell_id,facility_id,dispense_id,entry_type) WHERE dispense_id IS NOT NULL;
CREATE TRIGGER stock_ledger_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.stock_ledger
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

CREATE FUNCTION medicuria_pharmacy.guard_ledger_entry() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE m medicuria_pharmacy.movement_requests%ROWTYPE;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT * INTO m FROM medicuria_pharmacy.movement_requests
   WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND movement_id = NEW.movement_id;
  IF NOT FOUND OR m.status <> 'APPROVED' OR m.movement_type <> NEW.entry_type OR m.batch_id <> NEW.batch_id
     OR m.location_code <> NEW.location_code OR m.quantity <> abs(NEW.on_hand_delta) THEN
   RAISE EXCEPTION 'a stock movement needs its approved request' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_ledger_guard BEFORE INSERT ON medicuria_pharmacy.stock_ledger
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_ledger_entry();

CREATE FUNCTION medicuria_pharmacy.apply_ledger_entry() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 -- zero first: the row CHECKs are evaluated on the proposed insert, so deltas apply through the UPDATE
 INSERT INTO medicuria_pharmacy.stock_balances(cell_id,facility_id,batch_id,location_code)
 VALUES (NEW.cell_id,NEW.facility_id,NEW.batch_id,NEW.location_code)
 ON CONFLICT (cell_id,facility_id,batch_id,location_code) DO NOTHING;
 UPDATE medicuria_pharmacy.stock_balances
  SET on_hand = on_hand + NEW.on_hand_delta, reserved = reserved + NEW.reserved_delta, updated_at = clock_timestamp()
  WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND batch_id = NEW.batch_id AND location_code = NEW.location_code;
 RETURN NULL;
END $f$;
CREATE TRIGGER stock_ledger_apply AFTER INSERT ON medicuria_pharmacy.stock_ledger
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.apply_ledger_entry();

COMMIT;
