-- MEDICURIA V1991 (M14, additive): a steriliser whose last biological test failed starts no cycle and has no load released until a test passes.
--  * Until now a failed biological test only sent a message: the machine could run on and its loads could be released as sterile.
--    Setting M14 cssd_failed_biological_test_stops_steriliser (ships 1). 0: the hospital only warns and lists the sets to check again.
--  * The rule in force and the last test are stamped on the cycle when it starts and again when it is released, always from the setting and the test
--    register, never from what the writer sent; the check reads the two stamps.
--  * Failing or recalling a load stays possible at any time. A failed indicator is never released, whatever this setting says (V538).
-- The earlier service keeps working: it is refused by the check where the rule applies. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1991.
BEGIN;
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD COLUMN biological_stop boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD COLUMN biological_failed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m14_cssd_cycles.biological_stop IS 'M14 cssd_failed_biological_test_stops_steriliser was 1 when the cycle started or its load was released';
COMMENT ON COLUMN medicuria_operations.m14_cssd_cycles.biological_failed IS 'the last biological test of the steriliser was a failed one at that moment';
-- Runs before m14_cssd_cycle_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND NOT (OLD.state='CHECK' AND NEW.state='RELEASED') THEN
  NEW.biological_stop:=OLD.biological_stop; NEW.biological_failed:=OLD.biological_failed; RETURN NEW;
 END IF;
 NEW.biological_stop:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M14','cssd_failed_biological_test_stops_steriliser',1)=1;
 NEW.biological_failed:=COALESCE((SELECT e.result='FAIL' FROM medicuria_operations.m14_cssd_steriliser_events e
  WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.sterilizer_id=NEW.sterilizer_id AND e.kind='BIOLOGICAL_TEST'
  ORDER BY e.occurred_at DESC,e.event_id DESC LIMIT 1),false);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule() FROM PUBLIC;
CREATE TRIGGER a_m14_cssd_cycle_biological_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m14_cssd_cycles
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule();
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD CONSTRAINT m14_cssd_cycle_biological_test CHECK(NOT (biological_stop AND biological_failed));
COMMIT;
