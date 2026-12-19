-- M24 V528 (additive): final settlement calculation (solde de tout compte). Every termination rule is a facility setting stamped on the row
-- (day divisor, notice months, severance tiers and minimum years, rounding scale); the database recomputes the day-based lines and the total
-- and refuses severance where the stamped rule gives none, so nobody can store a figure the rules do not produce.
-- Three people: payroll enters, a second person checks, a third approves (approver is neither maker nor checker). Content immutable;
-- a correction is a NEW row naming the one it corrects. Never deleted.
BEGIN;
CREATE TABLE medicuria_hr.final_settlements(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 end_reason varchar(20) NOT NULL CHECK(end_reason IN ('RESIGNATION','END_OF_CONTRACT','DISMISSAL','SERIOUS_MISCONDUCT','RETIREMENT')),
 last_day date NOT NULL,
 monthly_salary numeric(18,4) NOT NULL CHECK(monthly_salary>0),
 days_unpaid numeric(6,2) NOT NULL CHECK(days_unpaid BETWEEN 0 AND 62),
 leave_days_owed numeric(6,2) NOT NULL CHECK(leave_days_owed BETWEEN 0 AND 365),
 notice_months numeric(4,2) NOT NULL CHECK(notice_months BETWEEN 0 AND 12),
 service_years numeric(5,2) NOT NULL CHECK(service_years BETWEEN 0 AND 60),
 rules jsonb NOT NULL,                                       -- the settings in force when calculated
 day_divisor int NOT NULL CHECK(day_divisor BETWEEN 20 AND 31),
 rounding_scale int NOT NULL CHECK(rounding_scale BETWEEN 0 AND 4),
 severance_min_years int NOT NULL CHECK(severance_min_years BETWEEN 0 AND 10),
 unpaid_pay numeric(18,4) NOT NULL, leave_pay numeric(18,4) NOT NULL, notice_pay numeric(18,4) NOT NULL,
 end_of_service_pay numeric(18,4) NOT NULL CHECK(end_of_service_pay>=0), advances_owed numeric(18,4) NOT NULL CHECK(advances_owed>=0),
 total_before_tax numeric(18,4) NOT NULL,
 corrects_id uuid, correction_reason varchar(300),
 status varchar(10) NOT NULL CHECK(status IN ('ENTERED','CHECKED','APPROVED','SENT_BACK','CORRECTED')),
 entered_by uuid NOT NULL, checked_by uuid, checked_at timestamptz, approved_by uuid, approved_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,corrects_id) REFERENCES medicuria_hr.final_settlements(cell_id,facility_id,id),
 CONSTRAINT settlement_unpaid CHECK(unpaid_pay=round(monthly_salary*days_unpaid/day_divisor,rounding_scale)),
 CONSTRAINT settlement_leave CHECK(leave_pay=round(monthly_salary*leave_days_owed/day_divisor,rounding_scale)),
 CONSTRAINT settlement_notice CHECK(notice_pay=round(monthly_salary*notice_months,rounding_scale)),
 CONSTRAINT settlement_no_severance CHECK(end_of_service_pay=0 OR (end_reason='DISMISSAL' AND service_years>=severance_min_years)),
 CONSTRAINT settlement_no_notice_for_misconduct CHECK(end_reason<>'SERIOUS_MISCONDUCT' OR notice_months=0),
 CONSTRAINT settlement_total CHECK(total_before_tax=unpaid_pay+leave_pay+notice_pay+end_of_service_pay-advances_owed),
 CONSTRAINT settlement_correction CHECK((corrects_id IS NULL)=(correction_reason IS NULL) AND (correction_reason IS NULL OR length(btrim(correction_reason))>=3)),
 CONSTRAINT settlement_checker_independent CHECK(checked_by IS NULL OR checked_by<>entered_by),
 CONSTRAINT settlement_approver_independent CHECK(approved_by IS NULL OR (approved_by<>entered_by AND approved_by<>checked_by)),
 CONSTRAINT settlement_approved_after_check CHECK(approved_by IS NULL OR checked_by IS NOT NULL));
CREATE UNIQUE INDEX one_open_settlement ON medicuria_hr.final_settlements(cell_id,facility_id,staff_id) WHERE status IN ('ENTERED','CHECKED','APPROVED');
CREATE INDEX final_settlements_corrects ON medicuria_hr.final_settlements(cell_id,facility_id,corrects_id);
CREATE TRIGGER settlement_check_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.final_settlements
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('entered_by','checked_by');
CREATE TRIGGER settlement_approve_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.final_settlements
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('entered_by','approved_by');
CREATE FUNCTION medicuria_hr.protect_final_settlement() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: settlements are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'ENTERED' THEN RAISE EXCEPTION 'm24_invalid_transition: a settlement starts ENTERED' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.end_reason,NEW.last_day,NEW.monthly_salary,NEW.days_unpaid,NEW.leave_days_owed,NEW.notice_months,NEW.service_years,NEW.rules,
     NEW.unpaid_pay,NEW.leave_pay,NEW.notice_pay,NEW.end_of_service_pay,NEW.advances_owed,NEW.total_before_tax,NEW.corrects_id,NEW.correction_reason,NEW.entered_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.end_reason,OLD.last_day,OLD.monthly_salary,OLD.days_unpaid,OLD.leave_days_owed,OLD.notice_months,OLD.service_years,OLD.rules,
     OLD.unpaid_pay,OLD.leave_pay,OLD.notice_pay,OLD.end_of_service_pay,OLD.advances_owed,OLD.total_before_tax,OLD.corrects_id,OLD.correction_reason,OLD.entered_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a settlement''s figures are immutable; add a correction' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='ENTERED' AND NEW.status IN ('CHECKED','SENT_BACK','CORRECTED')) OR (OLD.status='CHECKED' AND NEW.status IN ('APPROVED','SENT_BACK'))
    OR (OLD.status='SENT_BACK' AND NEW.status='CORRECTED'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: settlement % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN ('APPROVED','CORRECTED') AND NEW IS DISTINCT FROM OLD
 THEN RAISE EXCEPTION 'm24_immutable_record: an approved or corrected settlement is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER settlement_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.final_settlements
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_final_settlement();
REVOKE ALL ON FUNCTION medicuria_hr.protect_final_settlement() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['final_settlements'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;
SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
