-- MEDICURIA V1728 (M22, additive): whether a temperature excursion needs a second person is the hospital's choice (owner decision, 27 December 2026).
--  * Until now the person who held a batch after a temperature out of range could never record the decision on it (service) or close it (V1722 and the service).
--  * Setting M22 stock_excursion_needs_second_person (ships 1, as before). 0: the same person may, with the right to correct stock.
--    It protects patients: with 0 one mistaken person can release a spoiled batch. The decision itself is still written down before the batch is released.
--  * NOT VALID: stored decisions are not read again.
-- The setting asks for a second person by its name, so switching it off takes a reason and another person (V1666).
-- The rule in force is stamped on the row, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting) and V1722. Undo: U1728.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.stock_recalls
 ADD COLUMN decision_single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_recalls.decision_single_person_allowed IS 'M22 stock_excursion_needs_second_person was 0 when the decision on the excursion was recorded';
COMMENT ON COLUMN medicuria_operations.stock_recalls.single_person_allowed IS 'M22 stock_hold_needs_second_person (an excursion: stock_excursion_needs_second_person) was 0 when it was closed';
CREATE OR REPLACE FUNCTION medicuria_operations.stock_recall_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='OPEN' AND NEW.status='CLOSED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22',
   CASE WHEN NEW.kind='EXCURSION' THEN 'stock_excursion_needs_second_person' ELSE 'stock_hold_needs_second_person' END,1)=0;
 END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.stock_excursion_decision_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.decision_single_person_allowed:=false; RETURN NEW; END IF;
 NEW.decision_single_person_allowed:=OLD.decision_single_person_allowed;
 IF (NEW.pharmacist_decided_by,NEW.pharmacist_decided_at,NEW.pharmacist_decision) IS DISTINCT FROM (OLD.pharmacist_decided_by,OLD.pharmacist_decided_at,OLD.pharmacist_decision) THEN
  NEW.decision_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_excursion_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_excursion_decision_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_excursion_decision_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_recalls
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_excursion_decision_rule();
ALTER TABLE medicuria_operations.stock_recalls
 ADD CONSTRAINT stock_recalls_decision_other_person CHECK(pharmacist_decided_by IS NULL OR pharmacist_decided_by<>started_by OR decision_single_person_allowed) NOT VALID;
COMMIT;
