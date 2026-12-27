-- MEDICURIA V1662 (M22, additive): whether a stock adjustment needs a second person is the hospital's choice.
--  * Until now neither the person who asked for an adjustment nor the one who counted could decide it (V025), so a store with one keeper could never
--    correct its stock. Setting M22 adjustment_needs_second_person (ships 1, as before). 0: the same person may, with the right to decide adjustments.
--  * The rule in force is stamped on the adjustment at the decision, always from the setting and never from what the writer sent; the guard and the check
--    read the stamp. The review of a signed stock count (the counting sheet) is another step and is not touched.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1662.
BEGIN;
ALTER TABLE medicuria_operations.stock_adjustments ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_adjustments.single_person_allowed IS 'M22 adjustment_needs_second_person was 0 when the adjustment was decided';

-- The guard of V025, reading the stamp.
CREATE OR REPLACE FUNCTION medicuria_operations.guard_stock_adjustment() RETURNS trigger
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
 IF OLD.state<>'PENDING' OR NEW.state='PENDING' OR (NEW.reviewed_by=OLD.requested_by AND NOT NEW.single_person_allowed)
 THEN RAISE EXCEPTION 'invalid_adjustment_review'; END IF;
 RETURN NEW;
END $$;

-- Runs before stock_adjustment_review_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.stock_adjustment_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='PENDING' AND NEW.state IN('APPROVED','REJECTED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','adjustment_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_adjustment_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_adjustment_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_adjustments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_adjustment_person_rule();

-- V025 gave this check no name: it is the only one that compares the two people.
DO $do$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_adjustments'::regclass AND contype='c'
  AND position('reviewed_by <> requested_by' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_operations.stock_adjustments DROP CONSTRAINT %I',n);
END $do$;
ALTER TABLE medicuria_operations.stock_adjustments ADD CONSTRAINT stock_adjustments_review_shape
 CHECK((reviewed_by IS NULL AND reviewed_at IS NULL AND state='PENDING') OR
       (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND state<>'PENDING' AND (reviewed_by<>requested_by OR single_person_allowed)));
COMMIT;
