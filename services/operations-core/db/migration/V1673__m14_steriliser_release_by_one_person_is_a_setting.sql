-- MEDICURIA V1673 (M14, additive): whether another person releases a steriliser load is the hospital's choice.
--  * Until now the person who started a cycle could never release or fail it (V538), so a hospital with one person in sterilisation could never finish a load.
--    Setting M14 cssd_release_needs_second_person (ships 1, as before). 0: the same person may.
--  * The rule in force is stamped on the cycle at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
--  * Never a setting, and not touched: a failed indicator is never released (m14_cssd_cycle_release_indicator), the person of the decision is the signed-in
--    one (m14_cssd_cycle_guard), and the hand-over from recovery to the ward, which stays with two people.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1673.
BEGIN;
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m14_cssd_cycles.single_person_allowed IS 'M14 cssd_release_needs_second_person was 0 when the load was decided';
-- Runs before m14_cssd_cycle_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m14_cssd_cycle_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='CHECK' AND NEW.state IN('RELEASED','FAILED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M14','cssd_release_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_cycle_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m14_cssd_cycle_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m14_cssd_cycles
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_cssd_cycle_person_rule();
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP CONSTRAINT m14_cssd_cycle_second_person;
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD CONSTRAINT m14_cssd_cycle_second_person
 CHECK(decided_by IS NULL OR decided_by<>started_by OR single_person_allowed);
COMMIT;
