-- MEDICURIA V1723 (M22, additive): whether goods held on arrival and returned goods are released by a second person is the hospital's choice.
--  * Until now the person who received the goods could never release them, nor could the person who took back or inspected a return decide it (V144, V524).
--  * Setting M22 stock_check_needs_second_person (ships 1, as before). 0: the same person may, with the right to correct stock.
--  * Goods that expire soon keep their own setting (short_dated_acceptance, V1460): when a named person must confirm them, only that person releases them.
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1723.
BEGIN;
ALTER TABLE medicuria_operations.stock_return_holds
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.stock_intake_holds
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_return_holds.single_person_allowed IS 'M22 stock_check_needs_second_person was 0 when the return was decided';
COMMENT ON COLUMN medicuria_operations.stock_intake_holds.single_person_allowed IS 'M22 stock_check_needs_second_person was 0 when the delivery was released or refused';
-- Both run before the guards of these tables (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.stock_return_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='HELD' AND NEW.state<>'HELD' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_check_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_return_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_return_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_return_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_return_person_rule();
CREATE FUNCTION medicuria_operations.stock_intake_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='HELD' AND NEW.state<>'HELD' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_check_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_intake_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_intake_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_intake_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_intake_person_rule();
-- The guard of V144, reading the stamp.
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
 IF NEW.decided_by IN (src.actor_id,cond.actor_id) AND NOT NEW.single_person_allowed THEN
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
-- V524 gave this check no name.
DO $do$
DECLARE n text; part text;
BEGIN
 FOREACH part IN ARRAY ARRAY['(released_by <> received_by)'] LOOP
  SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_intake_holds'::regclass AND contype='c' AND position(part IN pg_get_constraintdef(oid))>0;
  EXECUTE format('ALTER TABLE medicuria_operations.stock_intake_holds DROP CONSTRAINT %I',n);
 END LOOP;
END $do$;
ALTER TABLE medicuria_operations.stock_intake_holds
 ADD CONSTRAINT stock_intake_holds_decided CHECK((state='HELD' AND released_by IS NULL AND released_at IS NULL AND release_command_id IS NULL)
  OR (state<>'HELD' AND released_by IS NOT NULL AND released_at IS NOT NULL AND release_command_id IS NOT NULL
   AND (released_by<>received_by OR single_person_allowed)));
COMMIT;
