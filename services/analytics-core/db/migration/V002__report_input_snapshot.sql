-- Freeze the exact published inputs selected by each new report request.
ALTER TABLE medicuria_analytics.report_runs
 ADD COLUMN input_snapshot jsonb CHECK (input_snapshot IS NULL OR jsonb_typeof(input_snapshot) = 'object');

CREATE FUNCTION medicuria_analytics.protect_report_snapshot() RETURNS trigger
 LANGUAGE plpgsql AS $snapshot$
BEGIN
 IF NEW.input_snapshot IS DISTINCT FROM OLD.input_snapshot THEN
  RAISE EXCEPTION 'm28_immutable_record: report inputs are fixed at queue time'
   USING ERRCODE = 'integrity_constraint_violation';
 END IF;
 RETURN NEW;
END
$snapshot$;

CREATE TRIGGER report_snapshot_immutable
 BEFORE UPDATE ON medicuria_analytics.report_runs
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_report_snapshot();
