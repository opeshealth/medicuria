-- MEDICURIA U1723 (operations-core) - takes V1723 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- NOT VALID: finished records one person decided while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1723 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m22_guard_return_hold() RETURNS trigger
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
DROP TRIGGER a_stock_return_person_rule ON medicuria_operations.stock_return_holds;
DROP FUNCTION medicuria_operations.stock_return_person_rule();
DROP TRIGGER a_stock_intake_person_rule ON medicuria_operations.stock_intake_holds;
DROP FUNCTION medicuria_operations.stock_intake_person_rule();
ALTER TABLE medicuria_operations.stock_return_holds
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.stock_intake_holds
 DROP CONSTRAINT stock_intake_holds_decided;
ALTER TABLE medicuria_operations.stock_intake_holds
 ADD CONSTRAINT stock_intake_holds_check CHECK((state='HELD' AND released_by IS NULL AND released_at IS NULL AND release_command_id IS NULL)
  OR (state<>'HELD' AND released_by IS NOT NULL AND released_at IS NOT NULL AND release_command_id IS NOT NULL
   AND released_by<>received_by)) NOT VALID,
 DROP COLUMN single_person_allowed;
COMMIT;
