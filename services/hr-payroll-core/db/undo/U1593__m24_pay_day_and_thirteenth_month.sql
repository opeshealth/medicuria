-- M24 U1593 - takes V1593 back. Run by a person, never by the migrator, after the earlier HR service runs again.
-- Lost: the planned pay date of each run and the base of a 13th month; the amounts paid stay on the pay lines.
-- The migrator's list still names V1593 afterwards: remove that line by hand.
BEGIN;
SET LOCAL lock_timeout='15s';
DROP TRIGGER roster_shifts_04_marked_once ON medicuria_hr.roster_shifts;
DROP FUNCTION medicuria_hr.overtime_marked_once();
DROP FUNCTION medicuria_hr.pay_day_places();
DROP TRIGGER payroll_runs_07_pay_calendar ON medicuria_hr.payroll_runs;
DROP FUNCTION medicuria_hr.pay_calendar_guard();
DROP FUNCTION medicuria_hr.pay_calendar_setting(text,text);
ALTER TABLE medicuria_hr.payroll_runs DROP COLUMN planned_pay_date, DROP COLUMN thirteenth_month_base;
COMMIT;
