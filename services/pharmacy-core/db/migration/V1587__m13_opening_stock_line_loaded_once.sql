-- MEDICURIA M13 V1587 (additive): an opening stock file does not load again a batch and place that an earlier applied file loaded.
-- V1583 knows a file by its bytes. The same workbook saved again in Excel has other bytes and would add every quantity a second time. The setting
-- DISPENSING / OPENING_STOCK_SAME_LINE_ONCE (on as shipped) is read here as in MedicineOpeningService; off, the quantity is added as before.
-- Files that are already applied stay as they are. A file that waits now is checked when it is applied. Undo: undo/U1587__m13_opening_stock_line_loaded_once.sql.
BEGIN;
CREATE INDEX opening_import_lines_place ON medicuria_pharmacy.opening_import_lines(cell_id,facility_id,batch_id,location_code);
CREATE FUNCTION medicuria_pharmacy.guard_opening_import_once() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'OPENING_STOCK_SAME_LINE_ONCE')->>'required')::boolean,true) THEN RETURN NEW; END IF;
 -- The lock the service takes: two files are never applied side by side in one hospital.
 PERFORM pg_advisory_xact_lock(hashtextextended('m13|opening-stock|'||NEW.cell_id||'|'||NEW.facility_id,13));
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.opening_import_lines l
   JOIN medicuria_pharmacy.opening_import_lines e ON e.cell_id = l.cell_id AND e.facility_id = l.facility_id AND e.batch_id = l.batch_id AND e.location_code = l.location_code AND e.import_id <> l.import_id
   JOIN medicuria_pharmacy.opening_imports i ON i.cell_id = e.cell_id AND i.facility_id = e.facility_id AND i.import_id = e.import_id AND i.state = 'APPLIED'
   WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.import_id = NEW.import_id) THEN
  RAISE EXCEPTION 'an earlier opening stock file loaded this batch and place' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER opening_imports_once BEFORE UPDATE ON medicuria_pharmacy.opening_imports
 FOR EACH ROW WHEN (OLD.state = 'WAITING' AND NEW.state = 'APPLIED') EXECUTE FUNCTION medicuria_pharmacy.guard_opening_import_once();
COMMIT;
