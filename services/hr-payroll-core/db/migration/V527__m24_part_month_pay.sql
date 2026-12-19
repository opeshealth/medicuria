-- M24 V527 (additive): part-month pay for people who start or leave during a month. Pay = monthly salary x days worked / working days,
-- rounded to the stamped scale (setting pay_register_rounding_scale); the database recomputes it, so a wrong figure cannot be stored.
-- Payroll enters; a second, independent person checks or sends back (V002 maker-checker + row CHECK). Content is immutable: a correction
-- is a NEW row naming the one it corrects (which becomes CORRECTED), so history is added to, never edited. Rows are never deleted.
BEGIN;
CREATE TABLE medicuria_hr.part_month_pay(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 pay_month date NOT NULL CHECK(extract(day FROM pay_month)=1),
 monthly_salary numeric(18,4) NOT NULL CHECK(monthly_salary>0),
 working_days int NOT NULL CHECK(working_days BETWEEN 1 AND 31),
 days_worked numeric(5,2) NOT NULL CHECK(days_worked>=0),
 reason varchar(10) NOT NULL CHECK(reason IN ('STARTER','LEAVER')),
 rounding_scale int NOT NULL CHECK(rounding_scale BETWEEN 0 AND 4),
 pay_amount numeric(18,4) NOT NULL,
 corrects_id uuid, correction_reason varchar(300),
 status varchar(10) NOT NULL CHECK(status IN ('ENTERED','CHECKED','SENT_BACK','CORRECTED')),
 entered_by uuid NOT NULL, checked_by uuid, checked_at timestamptz, check_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,corrects_id) REFERENCES medicuria_hr.part_month_pay(cell_id,facility_id,id),
 CONSTRAINT part_month_days CHECK(days_worked<=working_days),
 CONSTRAINT part_month_amount CHECK(pay_amount=round(monthly_salary*days_worked/working_days,rounding_scale)),
 CONSTRAINT part_month_correction CHECK((corrects_id IS NULL)=(correction_reason IS NULL) AND (correction_reason IS NULL OR length(btrim(correction_reason))>=3)),
 CONSTRAINT part_month_checker_independent CHECK(checked_by IS NULL OR checked_by<>entered_by),
 CONSTRAINT part_month_checked CHECK((status IN ('CHECKED','SENT_BACK'))=(checked_by IS NOT NULL) OR status='CORRECTED'));
CREATE UNIQUE INDEX one_open_part_month ON medicuria_hr.part_month_pay(cell_id,facility_id,staff_id,pay_month) WHERE status IN ('ENTERED','CHECKED');
CREATE INDEX part_month_pay_staff ON medicuria_hr.part_month_pay(cell_id,facility_id,staff_id);
CREATE INDEX part_month_pay_corrects ON medicuria_hr.part_month_pay(cell_id,facility_id,corrects_id);
CREATE TRIGGER part_month_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.part_month_pay
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('entered_by','checked_by');
CREATE FUNCTION medicuria_hr.protect_part_month_pay() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: part-month pay is never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'ENTERED' THEN RAISE EXCEPTION 'm24_invalid_transition: part-month pay starts ENTERED' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.pay_month,NEW.monthly_salary,NEW.working_days,NEW.days_worked,NEW.reason,NEW.rounding_scale,NEW.pay_amount,NEW.corrects_id,NEW.correction_reason,NEW.entered_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.pay_month,OLD.monthly_salary,OLD.working_days,OLD.days_worked,OLD.reason,OLD.rounding_scale,OLD.pay_amount,OLD.corrects_id,OLD.correction_reason,OLD.entered_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: part-month pay content is immutable; add a correction' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='ENTERED' AND NEW.status IN ('CHECKED','SENT_BACK','CORRECTED')) OR (OLD.status='SENT_BACK' AND NEW.status='CORRECTED'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: part-month % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN ('CHECKED','CORRECTED') AND NEW IS DISTINCT FROM OLD
 THEN RAISE EXCEPTION 'm24_immutable_record: a checked or corrected entry is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER part_month_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.part_month_pay
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_part_month_pay();
REVOKE ALL ON FUNCTION medicuria_hr.protect_part_month_pay() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['part_month_pay'] LOOP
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
