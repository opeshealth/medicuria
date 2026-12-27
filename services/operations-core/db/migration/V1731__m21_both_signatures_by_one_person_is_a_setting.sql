-- MEDICURIA V1731 (M21, additive): whether the two signatures of a large purchase come from two people is the hospital's choice (owner decision, 27 December 2026).
--  * Until now the person who gave the first signature could never approve the same purchase (V1020 and the service).
--  * Setting M21 two_signatures_need_second_person (ships 1, as before). 0: one person may give both. Both signatures are still given, each one recorded.
--  * The amount from which two signatures are asked stays its own setting (two_signatures_above_minor). Supplier bills are not touched.
-- The setting asks for a second person by its name, so switching it off takes a reason and another person (V1666).
-- The rule in force is stamped on the row, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting) and V1020. Undo: U1731.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.m21_approval_stamps ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m21_approval_stamps.single_person_allowed IS 'M21 two_signatures_need_second_person was 0 when the purchase was approved';
CREATE FUNCTION medicuria_operations.m21_both_signatures_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','two_signatures_need_second_person',1)=0;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_both_signatures_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_both_signatures_rule BEFORE INSERT ON medicuria_operations.m21_approval_stamps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_both_signatures_rule();
ALTER TABLE medicuria_operations.m21_approval_stamps
 DROP CONSTRAINT m21_two_signatures_above,
 ADD CONSTRAINT m21_two_signatures_above CHECK(threshold_minor=0 OR amount_minor<=threshold_minor
  OR (first_signer IS NOT NULL AND (first_signer<>approver OR single_person_allowed)));
COMMIT;
