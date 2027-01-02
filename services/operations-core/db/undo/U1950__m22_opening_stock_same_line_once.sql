-- MEDICURIA U1950 (operations-core) - takes V1950 back: the function of V1870 returns. Run by a person, never by the migrator, and only after the
-- earlier operations-core runs again. No data is lost. The migrator's list (medicuria_migrator.applied) still names V1950 afterwards: remove that line by hand.
BEGIN;
DROP INDEX medicuria_operations.stock_movements_opening_line;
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
 PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,NEW.item_id);
 PERFORM medicuria_operations.m22_refuse_retired_bin(NEW.cell_id,NEW.facility_id,NEW.bin_code);
 RETURN NEW;
END $f$;
COMMIT;
