-- MEDICURIA U1662 (operations-core) - takes V1662 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards a stock adjustment is decided by another person in every case again, as V025 asks. Lost: the stamp; the adjustments and their audit records stay.
-- NOT VALID: adjustments one person decided while the setting allowed it are kept as they are (a decided adjustment never changes); every new row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1662 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
-- V1720 rewrote the function removed here: it is taken back first.
DO $u$ BEGIN
 IF to_regprocedure('medicuria_operations.stock_count_person_rule()') IS NOT NULL THEN RAISE EXCEPTION 'run U1720 first'; END IF;
END $u$;
DROP TRIGGER a_stock_adjustment_person_rule ON medicuria_operations.stock_adjustments;
DROP FUNCTION medicuria_operations.stock_adjustment_person_rule();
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
 IF OLD.state<>'PENDING' OR NEW.state='PENDING' OR NEW.reviewed_by=OLD.requested_by
 THEN RAISE EXCEPTION 'invalid_adjustment_review'; END IF;
 RETURN NEW;
END $$;
ALTER TABLE medicuria_operations.stock_adjustments DROP CONSTRAINT stock_adjustments_review_shape;
ALTER TABLE medicuria_operations.stock_adjustments ADD CONSTRAINT stock_adjustments_check
 CHECK((reviewed_by IS NULL AND reviewed_at IS NULL AND state='PENDING') OR
       (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND state<>'PENDING' AND reviewed_by<>requested_by)) NOT VALID;
ALTER TABLE medicuria_operations.stock_adjustments DROP COLUMN single_person_allowed;
COMMIT;
