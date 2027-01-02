-- M24 V1593 (additive): the pay day and the 13th month work.
-- A run keeps the pay day planned when it was calculated, and says on which base it pays the 13th month (empty: none). The database refuses a 13th month
-- the hospital did not switch on, in another month than the chosen one, or a second one within twelve months. Runs made before keep both empty.
-- It also closes a double mark on overtime: a corrected roster copies its shifts, so the same hours could be marked worked and paid once on each version.
-- Apply before the HR service of the same release. Undo: U1593.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.payroll_runs ADD COLUMN planned_pay_date date,
 ADD COLUMN thirteenth_month_base varchar(7) CONSTRAINT run_thirteenth_base CHECK(thirteenth_month_base IN ('BASE','AVERAGE'));
CREATE FUNCTION medicuria_hr.pay_calendar_setting(p_key text,p_default text) RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT COALESCE((SELECT btrim(f.value::text,'"') FROM medicuria_hr.facility_settings f WHERE f.setting_key=p_key),p_default)
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.pay_calendar_setting(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.pay_calendar_setting(text,text) TO medicuria_hr_runtime;
CREATE FUNCTION medicuria_hr.pay_calendar_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE p medicuria_hr.pay_periods%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (NEW.planned_pay_date,NEW.thirteenth_month_base) IS DISTINCT FROM (OLD.planned_pay_date,OLD.thirteenth_month_base) THEN
   RAISE EXCEPTION 'm24_immutable_record: calculated run results are immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.thirteenth_month_base IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO p FROM medicuria_hr.pay_periods x WHERE (x.cell_id,x.facility_id,x.id)=(NEW.cell_id,NEW.facility_id,NEW.period_id);
 IF medicuria_hr.pay_calendar_setting('thirteenth_month_enabled','0')<>'1'
    OR extract(month FROM p.period_end)::int<>medicuria_hr.pay_calendar_setting('thirteenth_month_pay_month','12')::int
    OR NEW.thirteenth_month_base<>medicuria_hr.pay_calendar_setting('thirteenth_month_base','BASE') THEN
  RAISE EXCEPTION 'm24_thirteenth_month: the settings of the hospital do not pay it in this month' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods o ON (o.cell_id,o.facility_id,o.id)=(r.cell_id,r.facility_id,r.period_id)
   WHERE (r.cell_id,r.facility_id)=(NEW.cell_id,NEW.facility_id) AND r.period_id<>NEW.period_id AND r.thirteenth_month_base IS NOT NULL AND r.status IN ('CALCULATED','SUBMITTED','APPROVED','RECONCILED')
    AND (o.employer_code,o.country_code)=(p.employer_code,p.country_code)
    AND date_trunc('month',o.period_end)>date_trunc('month',p.period_end)-interval '12 months' AND o.period_end<=p.period_end) THEN
  RAISE EXCEPTION 'm24_thirteenth_month: it was already paid in the last twelve months' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.pay_calendar_guard() FROM PUBLIC;
CREATE TRIGGER payroll_runs_07_pay_calendar BEFORE INSERT OR UPDATE ON medicuria_hr.payroll_runs FOR EACH ROW EXECUTE FUNCTION medicuria_hr.pay_calendar_guard();

-- The facilities that run payroll here, for the reminder before the pay day: identifiers only, with who opened the latest pay month.
CREATE FUNCTION medicuria_hr.pay_day_places() RETURNS TABLE(cell_id uuid,facility_id uuid,prepared_by uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 SELECT DISTINCT ON (p.cell_id,p.facility_id) p.cell_id,p.facility_id,p.created_by FROM medicuria_hr.pay_periods p ORDER BY p.cell_id,p.facility_id,p.period_start DESC,p.id
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.pay_day_places() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.pay_day_places() TO medicuria_hr_runtime;

-- Overtime is marked worked and paid on the roster in force only, and the same hours of one person are paid once. Marks made before stay as they are.
CREATE FUNCTION medicuria_hr.overtime_marked_once() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $t$
BEGIN
 IF (NEW.overtime_worked_at IS NULL OR OLD.overtime_worked_at IS NOT NULL) AND (NEW.overtime_paid_at IS NULL OR OLD.overtime_paid_at IS NOT NULL) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_hr.rosters r WHERE (r.cell_id,r.facility_id,r.id)=(NEW.cell_id,NEW.facility_id,NEW.roster_id) AND r.status='PUBLISHED') THEN
  RAISE EXCEPTION 'm24_overtime: it is marked on the published roster only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.overtime_paid_at IS NOT NULL AND OLD.overtime_paid_at IS NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('m24-overtime-paid|'||NEW.staff_id::text,0));
  IF EXISTS(SELECT 1 FROM medicuria_hr.roster_shifts o WHERE (o.cell_id,o.facility_id,o.staff_id)=(NEW.cell_id,NEW.facility_id,NEW.staff_id) AND o.id<>NEW.id
     AND o.overtime_paid_at IS NOT NULL AND o.starts_at<NEW.ends_at AND o.ends_at>NEW.starts_at) THEN
   RAISE EXCEPTION 'm24_overtime: these hours were already marked paid' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.overtime_marked_once() FROM PUBLIC;
CREATE TRIGGER roster_shifts_04_marked_once BEFORE UPDATE ON medicuria_hr.roster_shifts FOR EACH ROW EXECUTE FUNCTION medicuria_hr.overtime_marked_once();
COMMIT;
