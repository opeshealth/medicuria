-- MEDICURIA V025: M22 general-stores lot metadata (expiry), reorder levels, maker-checker stock
-- adjustments with reason codes, and bin-to-bin transfers. Non-medication stock only.
-- Migration role applies this after V001-V019; runtime role gets least privilege below.
BEGIN;

-- Lot metadata is set once (expiry/supplier cannot be silently rewritten after receipt).
CREATE TABLE medicuria_operations.stock_lots(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 expiry_date date,
 supplier_ref varchar(160),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id,lot_code),
 FOREIGN KEY(cell_id,facility_id,item_id)
  REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE INDEX stock_lots_expiry ON medicuria_operations.stock_lots
 (cell_id,facility_id,expiry_date) WHERE expiry_date IS NOT NULL;

CREATE TABLE medicuria_operations.stock_reorder_levels(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 reorder_point bigint NOT NULL CHECK(reorder_point>=0),
 reorder_quantity bigint NOT NULL CHECK(reorder_quantity>0),
 max_level bigint CHECK(max_level IS NULL OR max_level>=reorder_point),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id)
  REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);

-- Signed adjustment: direction + mandatory reason; applied only by an independent approver.
CREATE TABLE medicuria_operations.stock_adjustments(
 adjustment_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 bin_code varchar(160) NOT NULL,
 direction varchar(8) NOT NULL CHECK(direction IN('INCREASE','DECREASE')),
 quantity bigint NOT NULL CHECK(quantity>0 AND quantity<=1000000000),
 reason_code varchar(24) NOT NULL CHECK(reason_code IN
  ('COUNT_VARIANCE','DAMAGED','EXPIRED_WRITE_OFF','LOST','FOUND','DATA_CORRECTION')),
 narrative varchar(500) NOT NULL CHECK(length(btrim(narrative))>=5),
 count_id uuid,
 stock_version bigint NOT NULL CHECK(stock_version>=1),
 state varchar(16) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','APPROVED','REJECTED')),
 requested_by uuid NOT NULL,
 reviewed_by uuid,
 command_id uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reviewed_at timestamptz,
 CHECK((reviewed_by IS NULL AND reviewed_at IS NULL AND state='PENDING') OR
       (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND state<>'PENDING'
        AND reviewed_by<>requested_by)),
 UNIQUE(cell_id,facility_id,requested_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id,lot_code,bin_code)
  REFERENCES medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code),
 FOREIGN KEY(count_id) REFERENCES medicuria_operations.stock_counts(count_id)
);
-- A reviewed count can be turned into at most one adjustment.
CREATE UNIQUE INDEX stock_adjustments_one_per_count ON medicuria_operations.stock_adjustments(count_id)
 WHERE count_id IS NOT NULL;
CREATE INDEX stock_adjustments_pending ON medicuria_operations.stock_adjustments
 (cell_id,facility_id,requested_at,adjustment_id) WHERE state='PENDING';

CREATE FUNCTION medicuria_operations.guard_stock_adjustment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.adjustment_id,OLD.cell_id,OLD.facility_id,OLD.item_id,OLD.lot_code,OLD.bin_code,
     OLD.direction,OLD.quantity,OLD.reason_code,OLD.narrative,OLD.count_id,OLD.stock_version,
     OLD.requested_by,OLD.command_id,OLD.requested_at)
 IS DISTINCT FROM
    (NEW.adjustment_id,NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code,
     NEW.direction,NEW.quantity,NEW.reason_code,NEW.narrative,NEW.count_id,NEW.stock_version,
     NEW.requested_by,NEW.command_id,NEW.requested_at)
 THEN RAISE EXCEPTION 'immutable_adjustment_fields'; END IF;
 IF OLD.state<>'PENDING' OR NEW.state='PENDING' OR NEW.reviewed_by=OLD.requested_by
 THEN RAISE EXCEPTION 'invalid_adjustment_review'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER stock_adjustment_review_guard BEFORE UPDATE ON medicuria_operations.stock_adjustments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.guard_stock_adjustment();

-- Transfer header: exactly-once per actor+command; the two ledger rows share transfer_id.
CREATE TABLE medicuria_operations.stock_transfers(
 transfer_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 from_bin varchar(160) NOT NULL,
 to_bin varchar(160) NOT NULL,
 quantity bigint NOT NULL CHECK(quantity>0 AND quantity<=1000000),
 reference_code varchar(160) NOT NULL,
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 transferred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(from_bin<>to_bin),
 UNIQUE(cell_id,facility_id,actor_id,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id,lot_code,from_bin)
  REFERENCES medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code)
);

-- Ledger: transfer legs + traceability links. Journal stays append-only (SELECT,INSERT only).
ALTER TABLE medicuria_operations.stock_movements DROP CONSTRAINT stock_movements_movement_check;
ALTER TABLE medicuria_operations.stock_movements ADD CONSTRAINT stock_movements_movement_check
 CHECK(movement IN ('RECEIVE','RESERVE','ISSUE','RELEASE','RETURN','ADJUST','TRANSFER_OUT','TRANSFER_IN'));
ALTER TABLE medicuria_operations.stock_movements
 ADD COLUMN adjustment_id uuid REFERENCES medicuria_operations.stock_adjustments(adjustment_id),
 ADD COLUMN transfer_id uuid REFERENCES medicuria_operations.stock_transfers(transfer_id),
 ADD COLUMN direction varchar(8) CHECK(direction IS NULL OR direction IN('INCREASE','DECREASE'));
CREATE INDEX stock_movements_lot ON medicuria_operations.stock_movements
 (cell_id,facility_id,lot_code,occurred_at DESC);
CREATE INDEX stock_movements_reference ON medicuria_operations.stock_movements
 (cell_id,facility_id,reference_code,movement);

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stock_lots','stock_reorder_levels','stock_adjustments','stock_transfers']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_operations.stock_lots TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_reorder_levels TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_adjustments TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_transfers TO medicuria_operations_runtime;
COMMIT;
