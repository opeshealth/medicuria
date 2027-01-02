-- MEDICURIA M13 V1584 (additive): the reason OPENING_STOCK of an opening stock file is built in (owner, 2 January 2027).
-- Until now a hospital had to add OPENING_STOCK to its own list of reasons for a receipt before its first file could be sent in. The reason belongs to
-- the file, not to the hospital: each receipt a file writes now carries it without a version of that list (reason_config_id empty).
-- Every other movement keeps its reason from the hospital's approved list: an empty reason_config_id is taken only for a RECEIPT with this reason that is
-- exactly one line of a file that is being applied. No approved list is changed, and the receipts of earlier files keep the list they named.
-- Undo: undo/U1584__m13_opening_stock_reason_built_in.sql.
BEGIN;
ALTER TABLE medicuria_pharmacy.movement_requests ALTER COLUMN reason_config_id DROP NOT NULL;
ALTER TABLE medicuria_pharmacy.movement_requests ADD CONSTRAINT movement_requests_reason_source
 CHECK(reason_config_id IS NOT NULL OR (movement_type = 'RECEIPT' AND reason_code = 'OPENING_STOCK'));
CREATE FUNCTION medicuria_pharmacy.guard_opening_stock_reason() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.opening_import_lines l
   JOIN medicuria_pharmacy.opening_imports i ON i.cell_id = l.cell_id AND i.facility_id = l.facility_id AND i.import_id = l.import_id
   WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.movement_id = NEW.movement_id AND i.state = 'APPLIED'
    AND (l.batch_id,l.location_code,l.quantity,i.uploaded_by) = (NEW.batch_id,NEW.location_code,NEW.quantity,NEW.proposed_by)) THEN
  RAISE EXCEPTION 'the built-in reason belongs to the lines of an opening stock file' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER movement_opening_stock_reason BEFORE INSERT ON medicuria_pharmacy.movement_requests
 FOR EACH ROW WHEN (NEW.reason_config_id IS NULL) EXECUTE FUNCTION medicuria_pharmacy.guard_opening_stock_reason();
COMMIT;
