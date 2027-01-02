-- MEDICURIA V1950 (operations-core) - an opening stock line is loaded once only, unless the hospital says otherwise.
-- V1870 knows a file by its bytes. The same workbook saved again, or a corrected copy of it, has other bytes and would add every quantity a second
-- time. The setting M22 opening_stock_same_line_once (1 as shipped: refused; 0: a further file may add to the same item, batch and location) is read
-- here as in OpeningStockService. The apply step locks the balance before it writes the movement, so two files at the same moment cannot both pass.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.stock_opening_movement_evidence() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_opening_imports i WHERE i.import_id=NEW.opening_import_id AND i.cell_id=NEW.cell_id
   AND i.facility_id=NEW.facility_id AND i.state='APPLIED' AND i.decided_at>=transaction_timestamp()) THEN
  RAISE EXCEPTION 'opening_evidence_required' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_opening_import_lines l WHERE l.import_id=NEW.opening_import_id AND l.item_id=NEW.item_id
   AND l.lot_code=NEW.lot_code AND l.bin_code=NEW.bin_code AND l.quantity=NEW.quantity) THEN
  RAISE EXCEPTION 'opening_evidence_required' USING ERRCODE='23514';
 END IF;
 IF medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','opening_stock_same_line_once',1)=1
   AND EXISTS(SELECT 1 FROM medicuria_operations.stock_movements m WHERE m.cell_id=NEW.cell_id AND m.facility_id=NEW.facility_id AND m.item_id=NEW.item_id
    AND m.lot_code=NEW.lot_code AND m.bin_code=NEW.bin_code AND m.movement='OPENING_BALANCE' AND m.opening_import_id<>NEW.opening_import_id) THEN
  RAISE EXCEPTION 'already_loaded' USING ERRCODE='23514';
 END IF;
 PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,NEW.item_id);
 PERFORM medicuria_operations.m22_refuse_retired_bin(NEW.cell_id,NEW.facility_id,NEW.bin_code);
 RETURN NEW;
END $f$;
-- What the check and the trigger look up: the opening movements of one item, batch and location.
CREATE INDEX stock_movements_opening_line ON medicuria_operations.stock_movements(cell_id,facility_id,item_id,lot_code,bin_code) WHERE movement='OPENING_BALANCE';
COMMIT;
