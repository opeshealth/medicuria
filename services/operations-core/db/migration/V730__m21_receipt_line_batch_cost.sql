-- MEDICURIA V730 (M21, additive): a goods-received line records the batch it delivered (lot_code, already stored) together
-- with the unit cost and currency it was bought at, snapshotted from the purchase-order line and order when the line is inserted.
-- The pharmacy batch page reads the cost of a batch by its batch number (GET M21/procurement/batch-cost) and joins it to the
-- ACTIVE M19 tariff of the medicine (DISPENSE mapping) to show the margin. Receipt lines stay insert-only: no UPDATE is granted.
-- Rows written before this migration have no snapshot; the read falls back to the order line price.
BEGIN;
ALTER TABLE medicuria_operations.procurement_receipt_lines
 ADD COLUMN IF NOT EXISTS unit_cost_minor bigint CHECK(unit_cost_minor IS NULL OR unit_cost_minor>=0),
 ADD COLUMN IF NOT EXISTS currency char(3) CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$');

CREATE OR REPLACE FUNCTION medicuria_operations.m21_receipt_line_cost_snapshot() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,medicuria_operations AS $f$
BEGIN
 IF NEW.unit_cost_minor IS NULL THEN
  SELECT l.unit_price_minor INTO NEW.unit_cost_minor FROM medicuria_operations.procurement_lines l
   WHERE l.cell_id=NEW.cell_id AND l.facility_id=NEW.facility_id AND l.item_id=NEW.item_id AND l.line_no=NEW.line_no;
 END IF;
 IF NEW.currency IS NULL THEN
  SELECT o.currency INTO NEW.currency FROM medicuria_operations.procurement_orders o
   WHERE o.cell_id=NEW.cell_id AND o.facility_id=NEW.facility_id AND o.item_id=NEW.item_id;
 END IF;
 RETURN NEW;
END $f$;
DROP TRIGGER IF EXISTS m21_receipt_line_cost_snapshot ON medicuria_operations.procurement_receipt_lines;
CREATE TRIGGER m21_receipt_line_cost_snapshot BEFORE INSERT ON medicuria_operations.procurement_receipt_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_receipt_line_cost_snapshot();

CREATE INDEX IF NOT EXISTS procurement_receipt_lines_lot
 ON medicuria_operations.procurement_receipt_lines(cell_id,facility_id,upper(lot_code)) WHERE lot_code IS NOT NULL;
COMMIT;
