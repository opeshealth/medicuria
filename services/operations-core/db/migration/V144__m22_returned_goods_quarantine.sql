-- Medicuria V144: M22 returned goods are quarantined until an independent, recorded disposition.
-- Before V144 a RETURN added its quantity to issuable stock and the later condition record changed no balance,
-- so a damaged return could be reserved and issued. Reference practice: WHO good storage and distribution
-- practices for medical products (WHO TRS 1025, Annex 7), returned goods: quarantine, assess, decide, record.
-- The stock_movements journal stays append-only. Non-medication stock only.
BEGIN;

-- The migration owner may be a non-superuser, so FORCE RLS would hide every row from the backfill below.
-- It is lifted for the owner only inside this transaction (ACCESS EXCLUSIVE) and restored before COMMIT.
ALTER TABLE medicuria_operations.stock_balances NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_movements NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_custody_records NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_adjustments NO FORCE ROW LEVEL SECURITY;

-- held = quarantined part of on_hand. The CHECK makes it impossible to reserve or issue it through any code path.
ALTER TABLE medicuria_operations.stock_balances
 ADD COLUMN held bigint NOT NULL DEFAULT 0 CHECK(held>=0),
 ADD CONSTRAINT stock_balances_unreserved_covers_held CHECK(reserved<=on_hand-held);

ALTER TABLE medicuria_operations.stock_movements DROP CONSTRAINT stock_movements_movement_check;
ALTER TABLE medicuria_operations.stock_movements ADD CONSTRAINT stock_movements_movement_check
 CHECK(movement IN ('RECEIVE','RESERVE','ISSUE','RELEASE','RETURN','ADJUST','TRANSFER_OUT','TRANSFER_IN',
  'RETURN_RESTOCKED','RETURN_DISPOSED','RETURN_TO_SUPPLIER'));

-- RECALLED joins the closed list of return conditions. All earlier values stay valid.
ALTER TABLE medicuria_operations.stock_custody_records DROP CONSTRAINT stock_custody_records_check;
ALTER TABLE medicuria_operations.stock_custody_records ADD CONSTRAINT stock_custody_records_check
 CHECK((kind='RETURN' AND condition_code IN('SERVICEABLE','DAMAGED','EXPIRED','RECALLED','OPENED_OR_USED','QUARANTINE_REVIEW'))
    OR (kind='ISSUE' AND condition_code IS NULL));

-- One hold per RETURN ledger row. It is decided exactly once and names the single ledger row of that decision.
CREATE TABLE medicuria_operations.stock_return_holds(
 movement_id uuid PRIMARY KEY REFERENCES medicuria_operations.stock_movements(movement_id),
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 bin_code varchar(160) NOT NULL,
 quantity bigint NOT NULL CHECK(quantity>0),
 state varchar(20) NOT NULL DEFAULT 'HELD' CHECK(state IN('HELD','RETURN_RESTOCKED','RETURN_DISPOSED','RETURN_TO_SUPPLIER')),
 held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 disposition_movement_id uuid UNIQUE REFERENCES medicuria_operations.stock_movements(movement_id),
 reference_code varchar(160),
 narrative varchar(500) CHECK(narrative IS NULL OR length(btrim(narrative))>=5),
 decided_by uuid,
 command_id uuid,
 request_hash char(64) CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 decided_at timestamptz,
 CHECK((state='HELD' AND num_nonnulls(disposition_movement_id,reference_code,narrative,decided_by,command_id,request_hash,decided_at)=0)
    OR (state<>'HELD' AND num_nulls(disposition_movement_id,reference_code,narrative,decided_by,command_id,request_hash,decided_at)=0)),
 UNIQUE(cell_id,facility_id,decided_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id,lot_code,bin_code)
  REFERENCES medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code)
);
CREATE INDEX stock_return_holds_open ON medicuria_operations.stock_return_holds
 (cell_id,facility_id,item_id,lot_code,bin_code) WHERE state='HELD';

-- Existing data. Returns recorded as unfit, or never inspected, are quarantined up to what is still unreserved in that
-- lot and bin. Approved DAMAGED / EXPIRED_WRITE_OFF decreases made after a return (the only earlier disposition path)
-- are first set against the oldest such returns, so stock already written off is not held twice.
-- on_hand and the journal are unchanged. The version step makes counts and adjustments taken before this stale.
CREATE TEMP TABLE m22_legacy_returns ON COMMIT DROP AS
 SELECT m.movement_id,m.cell_id,m.facility_id,m.item_id,m.lot_code,m.bin_code,m.occurred_at,m.quantity AS outstanding
 FROM medicuria_operations.stock_movements m
 LEFT JOIN medicuria_operations.stock_custody_records c ON c.movement_id=m.movement_id
 WHERE m.movement='RETURN' AND c.condition_code IS DISTINCT FROM 'SERVICEABLE';
DO $backfill$
DECLARE w record; r record; left_qty bigint; take bigint;
BEGIN
 FOR w IN SELECT m.cell_id,m.facility_id,m.item_id,m.lot_code,m.bin_code,m.occurred_at,m.quantity
   FROM medicuria_operations.stock_movements m
   JOIN medicuria_operations.stock_adjustments a ON a.adjustment_id=m.adjustment_id
   WHERE m.movement='ADJUST' AND m.direction='DECREASE' AND a.reason_code IN('DAMAGED','EXPIRED_WRITE_OFF')
   ORDER BY m.occurred_at,m.movement_id LOOP
  left_qty:=w.quantity;
  FOR r IN SELECT movement_id,outstanding FROM m22_legacy_returns
    WHERE (cell_id,facility_id,item_id,lot_code,bin_code)=(w.cell_id,w.facility_id,w.item_id,w.lot_code,w.bin_code)
     AND occurred_at<=w.occurred_at AND outstanding>0 ORDER BY occurred_at,movement_id LOOP
   EXIT WHEN left_qty=0;
   take:=least(left_qty,r.outstanding);left_qty:=left_qty-take;
   UPDATE m22_legacy_returns SET outstanding=outstanding-take WHERE movement_id=r.movement_id;
  END LOOP;
 END LOOP;
 FOR r IN SELECT * FROM m22_legacy_returns WHERE outstanding>0 ORDER BY occurred_at DESC,movement_id LOOP
  SELECT least(r.outstanding,b.on_hand-b.reserved-b.held) INTO take FROM medicuria_operations.stock_balances b
   WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)=(r.cell_id,r.facility_id,r.item_id,r.lot_code,r.bin_code);
  CONTINUE WHEN take IS NULL OR take<=0;
  INSERT INTO medicuria_operations.stock_return_holds(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity)
   VALUES(r.movement_id,r.cell_id,r.facility_id,r.item_id,r.lot_code,r.bin_code,take);
  UPDATE medicuria_operations.stock_balances b SET held=b.held+take,version=b.version+1
   WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)=(r.cell_id,r.facility_id,r.item_id,r.lot_code,r.bin_code);
 END LOOP;
END $backfill$;

ALTER TABLE medicuria_operations.stock_balances FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_custody_records FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_adjustments FORCE ROW LEVEL SECURITY;

-- Database backstop for the service rules.
CREATE FUNCTION medicuria_operations.m22_guard_return_hold() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE src record; dsp record; cond record;
BEGIN
 SELECT * INTO src FROM medicuria_operations.stock_movements WHERE movement_id=NEW.movement_id;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'HELD' OR src.movement IS DISTINCT FROM 'RETURN' OR NEW.quantity IS DISTINCT FROM src.quantity
   OR (NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code)
    IS DISTINCT FROM (src.cell_id,src.facility_id,src.item_id,src.lot_code,src.bin_code)
  THEN RAISE EXCEPTION 'm22_invalid_return_hold' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF (OLD.movement_id,OLD.cell_id,OLD.facility_id,OLD.item_id,OLD.lot_code,OLD.bin_code,OLD.quantity,OLD.held_at)
  IS DISTINCT FROM (NEW.movement_id,NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code,NEW.quantity,NEW.held_at)
  OR OLD.state<>'HELD' OR NEW.state='HELD'
 THEN RAISE EXCEPTION 'm22_return_hold_immutable' USING ERRCODE='23514'; END IF;
 SELECT condition_code,actor_id INTO cond FROM medicuria_operations.stock_custody_records WHERE movement_id=NEW.movement_id;
 IF cond.actor_id IS NULL THEN RAISE EXCEPTION 'm22_return_inspection_required' USING ERRCODE='23514'; END IF;
 IF NEW.decided_by IN (src.actor_id,cond.actor_id) THEN
  RAISE EXCEPTION 'm22_return_maker_checker' USING ERRCODE='23514'; END IF;
 IF NEW.state='RETURN_RESTOCKED' AND (COALESCE(cond.condition_code,'') NOT IN('SERVICEABLE','QUARANTINE_REVIEW') OR EXISTS(
   SELECT 1 FROM medicuria_operations.stock_lots l WHERE l.cell_id=NEW.cell_id AND l.facility_id=NEW.facility_id
    AND l.item_id=NEW.item_id AND l.lot_code=NEW.lot_code AND l.expiry_date<current_date))
 THEN RAISE EXCEPTION 'm22_unfit_return_restock_refused' USING ERRCODE='23514'; END IF;
 SELECT * INTO dsp FROM medicuria_operations.stock_movements WHERE movement_id=NEW.disposition_movement_id;
 IF (dsp.movement,dsp.quantity,dsp.actor_id,dsp.cell_id,dsp.facility_id,dsp.item_id,dsp.lot_code,dsp.bin_code) IS DISTINCT FROM
    (NEW.state,NEW.quantity,NEW.decided_by,NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code)
 THEN RAISE EXCEPTION 'm22_return_disposition_movement_mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m22_guard_return_hold BEFORE INSERT OR UPDATE ON medicuria_operations.stock_return_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_guard_return_hold();

-- At commit: every new RETURN has its hold, and each balance's held quantity equals its undecided holds.
CREATE FUNCTION medicuria_operations.m22_check_return_held() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='stock_movements' THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_return_holds WHERE movement_id=NEW.movement_id)
  THEN RAISE EXCEPTION 'm22_return_must_be_quarantined' USING ERRCODE='23514'; END IF;
 END IF;
 IF (SELECT b.held FROM medicuria_operations.stock_balances b
   WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)=(NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code))
  IS DISTINCT FROM (SELECT COALESCE(sum(h.quantity),0)::bigint FROM medicuria_operations.stock_return_holds h
   WHERE (h.cell_id,h.facility_id,h.item_id,h.lot_code,h.bin_code)=(NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code)
    AND h.state='HELD')
 THEN RAISE EXCEPTION 'm22_held_quantity_mismatch' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER m22_return_quarantined AFTER INSERT ON medicuria_operations.stock_movements
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.movement='RETURN')
 EXECUTE FUNCTION medicuria_operations.m22_check_return_held();
CREATE CONSTRAINT TRIGGER m22_hold_reconciles AFTER INSERT OR UPDATE ON medicuria_operations.stock_return_holds
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_check_return_held();
CREATE CONSTRAINT TRIGGER m22_balance_held_reconciles AFTER INSERT OR UPDATE OF held ON medicuria_operations.stock_balances
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_check_return_held();
REVOKE ALL ON FUNCTION medicuria_operations.m22_guard_return_hold() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m22_check_return_held() FROM PUBLIC;

ALTER TABLE medicuria_operations.stock_return_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_return_holds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_return_holds FROM PUBLIC;
CREATE POLICY operations_scoped_access ON medicuria_operations.stock_return_holds
 FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.stock_return_holds TO medicuria_operations_runtime;
GRANT UPDATE(state,disposition_movement_id,reference_code,narrative,decided_by,command_id,request_hash,decided_at)
 ON medicuria_operations.stock_return_holds TO medicuria_operations_runtime;
COMMIT;
