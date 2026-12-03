-- M24 V005: one worked minute is approved once and paid once.
-- Apply with the DATABASE MIGRATION role after V004. No extension is needed and no existing attendance or payroll value is rewritten.
-- Overlaps approved before this migration are reported by GET /attendance/overlaps; payroll counts their shared time once.
-- Intervals are closed-open (clock_in inclusive, clock_out exclusive), so adjacent shifts do not overlap.
BEGIN;
CREATE INDEX attendance_approved_staff ON medicuria_hr.attendance_records (cell_id,facility_id,staff_id,clock_in) WHERE status='APPROVED';

CREATE FUNCTION medicuria_hr.refuse_attendance_overlap() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE other uuid;
BEGIN
 IF NEW.clock_out IS NULL THEN
  RAISE EXCEPTION 'm24_attendance_open: a record without a clock-out cannot be approved' USING ERRCODE='check_violation'; END IF;
 -- Under REPEATABLE READ the snapshot predates the lock below and would hide an approval committed while waiting.
 IF current_setting('transaction_isolation')='repeatable read' THEN
  RAISE EXCEPTION 'm24_attendance_overlap: approval requires read committed or serializable isolation' USING ERRCODE='exclusion_violation'; END IF;
 -- same per-employee lock as Db.lockAttendance; released at commit or rollback
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.staff_id::text,0));
 SELECT a.id INTO other FROM medicuria_hr.attendance_records a
  WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.staff_id=NEW.staff_id AND a.status='APPROVED' AND a.id<>NEW.id
   AND a.clock_in<NEW.clock_out AND a.clock_out>NEW.clock_in LIMIT 1;
 IF FOUND THEN
  RAISE EXCEPTION 'm24_attendance_overlap: % overlaps approved record %',NEW.id,other USING ERRCODE='exclusion_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER attendance_records_02_no_overlap BEFORE INSERT OR UPDATE ON medicuria_hr.attendance_records
 FOR EACH ROW WHEN (NEW.status='APPROVED') EXECUTE FUNCTION medicuria_hr.refuse_attendance_overlap();

-- Runs calculated before this migration summed overlapping rows. NULL marks them. employee NULL means anyone in the run.
ALTER TABLE medicuria_hr.payroll_runs ADD COLUMN attendance_counted_once boolean CHECK(attendance_counted_once);

CREATE FUNCTION medicuria_hr.run_double_counts_attendance(run uuid,employee uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_hr.payroll_runs r
  JOIN medicuria_hr.pay_periods p ON (p.cell_id,p.facility_id,p.id)=(r.cell_id,r.facility_id,r.period_id)
  JOIN medicuria_hr.payroll_lines l ON (l.cell_id,l.facility_id,l.run_id)=(r.cell_id,r.facility_id,r.id)
  JOIN medicuria_hr.contracts c ON (c.cell_id,c.facility_id,c.id)=(l.cell_id,l.facility_id,l.contract_id) AND c.pay_basis='HOURLY'
  JOIN medicuria_hr.attendance_records a ON (a.cell_id,a.facility_id,a.staff_id)=(l.cell_id,l.facility_id,l.staff_id)
   AND a.status='APPROVED' AND a.work_date BETWEEN p.period_start AND p.period_end
  JOIN medicuria_hr.attendance_records b ON (b.cell_id,b.facility_id,b.staff_id)=(a.cell_id,a.facility_id,a.staff_id)
   AND b.status='APPROVED' AND b.id<>a.id AND b.clock_in<a.clock_out AND b.clock_out>a.clock_in
  WHERE r.id=run AND (employee IS NULL OR l.staff_id=employee) AND r.attendance_counted_once IS NULL)
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.run_double_counts_attendance(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.run_double_counts_attendance(uuid,uuid) TO medicuria_hr_runtime;

-- An affected run can be rejected or reversed, then recalculated. It can no longer be approved or sent for payment.
CREATE FUNCTION medicuria_hr.guard_attendance_counting() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_TABLE_NAME='payment_instructions' THEN
  IF medicuria_hr.run_double_counts_attendance(NEW.run_id,NEW.staff_id) THEN
   RAISE EXCEPTION 'm24_attendance_overlap: recalculate the run before instructing payment' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF TG_OP='INSERT' THEN
  IF current_user='medicuria_hr_runtime' AND NEW.attendance_counted_once IS NULL THEN
   RAISE EXCEPTION 'm24_attendance_overlap: a payroll run must count each worked minute once' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSE
  IF NEW.attendance_counted_once IS DISTINCT FROM OLD.attendance_counted_once THEN
   RAISE EXCEPTION 'm24_immutable_record: attendance counting of a run is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.status='APPROVED' AND OLD.status<>'APPROVED' AND medicuria_hr.run_double_counts_attendance(NEW.id,NULL) THEN
   RAISE EXCEPTION 'm24_attendance_overlap: reject and recalculate the run' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER payroll_runs_03_attendance_counting BEFORE INSERT OR UPDATE ON medicuria_hr.payroll_runs
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_attendance_counting();
CREATE TRIGGER payment_instructions_02_attendance_counting BEFORE INSERT ON medicuria_hr.payment_instructions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_attendance_counting();
COMMIT;
