-- MEDICURIA U1728 (operations-core) - takes V1728 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1728 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_stock_excursion_decision_rule ON medicuria_operations.stock_recalls;
DROP FUNCTION medicuria_operations.stock_excursion_decision_rule();
CREATE OR REPLACE FUNCTION medicuria_operations.stock_recall_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='OPEN' AND NEW.status='CLOSED' AND NEW.kind<>'EXCURSION' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_hold_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
COMMENT ON COLUMN medicuria_operations.stock_recalls.single_person_allowed IS 'M22 stock_hold_needs_second_person was 0 when it was closed';
ALTER TABLE medicuria_operations.stock_recalls
 DROP CONSTRAINT stock_recalls_decision_other_person,
 DROP COLUMN decision_single_person_allowed;
COMMIT;
