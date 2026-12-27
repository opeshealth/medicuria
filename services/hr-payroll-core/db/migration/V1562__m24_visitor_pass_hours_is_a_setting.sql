-- M24 V1562 (additive): how many hours a visitor pass may be valid is a hospital setting (visitor_pass_max_hours, 24 by default, as before).
-- Until now 24 hours in the service and in the table (V502). The hours in force are stamped on the pass by the database when it is issued, always from the hospital's
-- setting and never from what the writer sent; the check reads the stamp, so a later change of the setting touches no pass already given.
-- Apply before the HR service of the same release; the earlier service keeps working (it stays at 24 hours). Undo: U1562.
BEGIN;
ALTER TABLE medicuria_hr.visitor_passes ADD COLUMN max_hours integer NOT NULL DEFAULT 24;
COMMENT ON COLUMN medicuria_hr.visitor_passes.max_hours IS 'Longest validity in hours the hospital allowed when the pass was issued (visitor_pass_max_hours, V1562)';
CREATE FUNCTION medicuria_hr.visitor_pass_hours_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $t$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.max_hours:=OLD.max_hours; RETURN NEW; END IF;
 NEW.max_hours:=COALESCE((SELECT (s.value #>> '{}')::integer FROM medicuria_hr.facility_settings s
  WHERE s.setting_key='visitor_pass_max_hours' AND s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id),24);
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.visitor_pass_hours_stamp() FROM PUBLIC;
CREATE TRIGGER a_visitor_pass_hours_stamp BEFORE INSERT OR UPDATE ON medicuria_hr.visitor_passes FOR EACH ROW EXECUTE FUNCTION medicuria_hr.visitor_pass_hours_stamp();
ALTER TABLE medicuria_hr.visitor_passes DROP CONSTRAINT visitor_pass_window;
ALTER TABLE medicuria_hr.visitor_passes ADD CONSTRAINT visitor_pass_window CHECK(valid_until>valid_from AND valid_until<=valid_from+make_interval(hours=>max_hours));
COMMIT;
