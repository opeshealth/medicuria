-- MEDICURIA V016 (M28, additive): whether another person approves a figure definition, a data export and a statistical report is the hospital's choice.
--  * Until now the person who wrote, asked for or prepared one could never approve it (V001, V011). Three settings, each shipped 1, as before:
--    metric_needs_second_person, export_needs_second_person, stat_report_needs_second_person. 0: the same person may, when they hold the right.
--  * The rule in force is stamped on the row when it is approved, always from the setting and never from what the writer sent; the check reads the stamp.
--  * Sources, report layouts, suppression policies and paper totals keep their own rule. Approved rows stay as they are.
-- The earlier service keeps working: it refuses the same person in every case. Undo: db/undo/U016.
BEGIN;
CREATE FUNCTION medicuria_analytics.person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE needed numeric;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.approved_by IS NULL AND NEW.approved_by IS NOT NULL THEN
  SELECT CASE WHEN jsonb_typeof(s.value)='number' THEN (s.value #>> '{}')::numeric END INTO needed FROM medicuria_analytics.facility_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.setting_key=TG_ARGV[0];
  NEW.single_person_allowed:=COALESCE(needed,1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_analytics.person_rule() FROM PUBLIC;

ALTER TABLE medicuria_analytics.metric_definitions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_analytics.metric_definitions.single_person_allowed IS 'M28 metric_needs_second_person was 0 when this metric was approved';
-- Its name runs before the guard of the table (triggers of one kind run in the order of their names).
CREATE TRIGGER a_metric_definitions_person_rule BEFORE INSERT OR UPDATE ON medicuria_analytics.metric_definitions
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.person_rule('metric_needs_second_person');
ALTER TABLE medicuria_analytics.metric_definitions DROP CONSTRAINT metric_approver_independent;
ALTER TABLE medicuria_analytics.metric_definitions ADD CONSTRAINT metric_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);

ALTER TABLE medicuria_analytics.exports ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_analytics.exports.single_person_allowed IS 'M28 export_needs_second_person was 0 when this export was approved';
-- Its name runs before the guard of the table (triggers of one kind run in the order of their names).
CREATE TRIGGER a_exports_person_rule BEFORE INSERT OR UPDATE ON medicuria_analytics.exports
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.person_rule('export_needs_second_person');
ALTER TABLE medicuria_analytics.exports DROP CONSTRAINT export_approver_independent;
ALTER TABLE medicuria_analytics.exports ADD CONSTRAINT export_approver_independent CHECK(approved_by IS NULL OR approved_by<>requested_by OR single_person_allowed);

ALTER TABLE medicuria_analytics.stat_reports ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_analytics.stat_reports.single_person_allowed IS 'M28 stat_report_needs_second_person was 0 when this report was approved';
-- Its name runs before the guard of the table (triggers of one kind run in the order of their names).
CREATE TRIGGER a_stat_reports_person_rule BEFORE INSERT OR UPDATE ON medicuria_analytics.stat_reports
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.person_rule('stat_report_needs_second_person');
ALTER TABLE medicuria_analytics.stat_reports DROP CONSTRAINT stat_approver_independent;
ALTER TABLE medicuria_analytics.stat_reports ADD CONSTRAINT stat_approver_independent CHECK(approved_by IS NULL OR approved_by<>prepared_by OR single_person_allowed);
COMMIT;
