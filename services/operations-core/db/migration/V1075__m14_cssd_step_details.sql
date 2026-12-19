-- MEDICURIA V1075 (M14): steriliser step details of the drawing 13-theatre.html (set steps "Method", "Visibly clean and dry",
-- "Pieces counted while packing", "Indicator placed inside"; refusals "Confirm it is clean and dry.", "Place the indicator.",
-- "The count does not match the set list: ", "A cycle is already running in it."). Set events stay add-only (V538 triggers); the details are
-- columns on the new event row. The rules below apply to every new CLEANED / PACKED event and every new cycle; Java checks them first.
BEGIN;
ALTER TABLE medicuria_operations.m14_cssd_set_events
 ADD COLUMN clean_method varchar(30) CHECK(clean_method IN('MANUAL','WASHER_DISINFECTOR','ULTRASONIC')),
 ADD COLUMN clean_dry_confirmed boolean,
 ADD COLUMN pieces_counted integer CHECK(pieces_counted BETWEEN 0 AND 500),
 ADD COLUMN indicator_placed boolean;

CREATE FUNCTION medicuria_operations.m14_cssd_step_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE expected integer;
BEGIN
 IF NEW.action='CLEANED' THEN
  IF NEW.clean_method IS NULL THEN RAISE EXCEPTION 'm14_cssd_clean_method_required'; END IF;
  IF NEW.clean_dry_confirmed IS NOT TRUE THEN RAISE EXCEPTION 'm14_cssd_clean_dry_required'; END IF;
 ELSIF NEW.action='PACKED' THEN
  IF NEW.indicator_placed IS NOT TRUE THEN RAISE EXCEPTION 'm14_cssd_indicator_not_placed'; END IF;
  SELECT pieces INTO expected FROM medicuria_operations.m14_cssd_sets WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND set_id=NEW.set_id;
  IF NEW.pieces_counted IS DISTINCT FROM expected THEN RAISE EXCEPTION 'm14_cssd_count_mismatch'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_cssd_step_guard BEFORE INSERT ON medicuria_operations.m14_cssd_set_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_cssd_step_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_step_guard() FROM PUBLIC;

CREATE FUNCTION medicuria_operations.m14_cssd_one_running_cycle() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.cell_id::text||NEW.facility_id::text||NEW.sterilizer_id::text,1438));
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_cssd_cycles c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id
    AND c.sterilizer_id=NEW.sterilizer_id AND c.cycle_id<>NEW.cycle_id AND c.state='RUNNING') THEN RAISE EXCEPTION 'm14_cssd_steriliser_busy'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_cssd_one_running_cycle BEFORE INSERT ON medicuria_operations.m14_cssd_cycles FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_cssd_one_running_cycle();
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_one_running_cycle() FROM PUBLIC;
COMMIT;
