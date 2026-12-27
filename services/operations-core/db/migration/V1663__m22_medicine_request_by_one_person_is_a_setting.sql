-- MEDICURIA V1663 (M22, additive): whether a pharmacy request to the stores needs a second person is the hospital's choice.
--  * Until now the person who asked could never answer the request (V1289), so a hospital where one person keeps the pharmacy and the stores could not
--    finish one. Setting M22 medicine_request_needs_second_person (ships 1, as before). 0: the same person may, with the right to answer requests.
--  * The rule in force is stamped on the request at the answer, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1663.
BEGIN;
ALTER TABLE medicuria_operations.stock_request_medicines ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_request_medicines.single_person_allowed IS 'M22 medicine_request_needs_second_person was 0 when the stores answered';
CREATE FUNCTION medicuria_operations.stock_request_medicine_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='WAITING' AND NEW.status IN('APPROVED','REJECTED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','medicine_request_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_request_medicine_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_request_medicine_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_request_medicines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_request_medicine_person_rule();
ALTER TABLE medicuria_operations.stock_request_medicines DROP CONSTRAINT stock_request_medicines_other_person;
ALTER TABLE medicuria_operations.stock_request_medicines ADD CONSTRAINT stock_request_medicines_other_person
 CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);
COMMIT;
