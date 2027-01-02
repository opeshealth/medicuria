-- M24 V1592 (additive): three things about pay.
-- 1. An allowance type says whether it is taxed (V761) and whether CNPS counts it (new, yes by default). Both marks are written on the allowance a
--    person gets, by the database and from the type, so nobody can send other ones. Allowances given before keep counting for both.
-- 2. An allowance may repeat every month until a last day, with one approval, and may be stopped earlier by another person than the one it pays.
-- 3. Cameroon pay rates approved when CAC, IRPP, RAV and TDL still meant something else carry no real pay run any more. The sets are not changed.
-- Apply before the HR service of the same release; the earlier service cannot run Cameroon pay on it and does not know the new
-- marks, so the HR service of this release stays when the others go back (KEEP_SERVICE in deploy.sh). Undo: U1592.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.allowance_types ADD COLUMN cnps_counted boolean NOT NULL DEFAULT true;
ALTER TABLE medicuria_hr.pay_adjustments
 ADD COLUMN allowance_type_id uuid, ADD COLUMN taxable boolean NOT NULL DEFAULT true, ADD COLUMN cnps_counted boolean NOT NULL DEFAULT true,
 ADD COLUMN repeat_until date, ADD COLUMN repeat_stopped_from date, ADD COLUMN stopped_by uuid, ADD COLUMN stopped_at timestamptz,
 ADD CONSTRAINT adj_allowance_type FOREIGN KEY(cell_id,facility_id,allowance_type_id) REFERENCES medicuria_hr.allowance_types(cell_id,facility_id,id),
 ADD CONSTRAINT adj_only_allowances CHECK(kind='ALLOWANCE' OR (allowance_type_id IS NULL AND repeat_until IS NULL AND taxable AND cnps_counted)),
 ADD CONSTRAINT adj_stop_whole CHECK((repeat_stopped_from IS NULL)=(stopped_by IS NULL) AND (stopped_by IS NULL)=(stopped_at IS NULL)),
 ADD CONSTRAINT adj_stop_in_time CHECK(repeat_stopped_from IS NULL OR (repeat_until IS NOT NULL AND repeat_stopped_from<=repeat_until AND status='APPROVED'));
CREATE INDEX pay_adjustments_allowance_type ON medicuria_hr.pay_adjustments(cell_id,facility_id,allowance_type_id) WHERE allowance_type_id IS NOT NULL;
CREATE INDEX pay_adjustments_repeating ON medicuria_hr.pay_adjustments(cell_id,facility_id,staff_id) WHERE repeat_until IS NOT NULL AND status='APPROVED';

CREATE FUNCTION medicuria_hr.allowance_marks() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 NEW.taxable:=true;NEW.cnps_counted:=true;NEW.repeat_stopped_from:=NULL;NEW.stopped_by:=NULL;NEW.stopped_at:=NULL;
 IF NEW.allowance_type_id IS NOT NULL THEN
  SELECT t.taxable,t.cnps_counted INTO NEW.taxable,NEW.cnps_counted FROM medicuria_hr.allowance_types t
   WHERE (t.cell_id,t.facility_id,t.id)=(NEW.cell_id,NEW.facility_id,NEW.allowance_type_id) AND t.status='APPROVED';
  IF NOT FOUND THEN RAISE EXCEPTION 'm24_invalid_allowance: the allowance type is not in use' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 IF NEW.repeat_until IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_hr.pay_periods p WHERE (p.cell_id,p.facility_id,p.id)=(NEW.cell_id,NEW.facility_id,NEW.period_id) AND p.period_end<NEW.repeat_until) THEN
  RAISE EXCEPTION 'm24_invalid_allowance: the last day is after the first month' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.allowance_marks() FROM PUBLIC;
CREATE TRIGGER pay_adjustments_01_allowance_marks BEFORE INSERT ON medicuria_hr.pay_adjustments FOR EACH ROW EXECUTE FUNCTION medicuria_hr.allowance_marks();

-- V007's function: the new content never changes either, and an approved repeating allowance may be stopped, once.
CREATE OR REPLACE FUNCTION medicuria_hr.protect_adjustment() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE stop boolean := false;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: pay adjustments are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='UPDATE' THEN
  stop := OLD.status='APPROVED' AND OLD.repeat_until IS NOT NULL AND OLD.stopped_by IS NULL AND NEW.stopped_by IS NOT NULL
   AND (NEW.status,NEW.approved_by,NEW.approved_at) IS NOT DISTINCT FROM (OLD.status,OLD.approved_by,OLD.approved_at);
  IF (OLD.status<>'REQUESTED' AND NOT stop) OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.period_id,NEW.staff_id,NEW.kind,NEW.amount,NEW.reason,NEW.requested_by,NEW.created_at,NEW.corrects_run_id,
      NEW.allowance_type_id,NEW.taxable,NEW.cnps_counted,NEW.repeat_until)
     IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.period_id,OLD.staff_id,OLD.kind,OLD.amount,OLD.reason,OLD.requested_by,OLD.created_at,OLD.corrects_run_id,
      OLD.allowance_type_id,OLD.taxable,OLD.cnps_counted,OLD.repeat_until) THEN
   RAISE EXCEPTION 'm24_immutable_record: a pay adjustment is decided once and its content never changes' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF stop THEN
   IF current_user='medicuria_hr_runtime' AND NEW.stopped_by IS DISTINCT FROM medicuria_hr.session_actor() THEN
    RAISE EXCEPTION 'm24_maker_checker: stopped_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
   RETURN NEW;
  END IF;
 END IF;
 IF NEW.corrects_run_id IS NOT NULL AND NEW.status<>'REJECTED' THEN
  -- serialises with a reversal of the corrected run
  PERFORM 1 FROM medicuria_hr.payroll_runs r WHERE (r.cell_id,r.facility_id,r.id)=(NEW.cell_id,NEW.facility_id,NEW.corrects_run_id) FOR SHARE;
  PERFORM 1 FROM medicuria_hr.payroll_runs r
   JOIN medicuria_hr.pay_periods o ON (o.cell_id,o.facility_id,o.id)=(r.cell_id,r.facility_id,r.period_id)
   JOIN medicuria_hr.pay_periods n ON (n.cell_id,n.facility_id,n.id)=(NEW.cell_id,NEW.facility_id,NEW.period_id)
   JOIN medicuria_hr.payroll_lines l ON (l.cell_id,l.facility_id,l.run_id,l.staff_id)=(r.cell_id,r.facility_id,r.id,NEW.staff_id)
   WHERE (r.cell_id,r.facility_id,r.id)=(NEW.cell_id,NEW.facility_id,NEW.corrects_run_id) AND r.status IN ('APPROVED','RECONCILED')
    AND n.status='OPEN' AND n.period_start>o.period_end AND (n.employer_code,n.country_code,n.currency)=(o.employer_code,o.country_code,o.currency);
  IF NOT FOUND THEN
   RAISE EXCEPTION 'm24_invalid_correction: a correction names an approved earlier run that paid the employee, and is posted in a later open period' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
DROP TRIGGER pay_adjustments_decider_not_subject ON medicuria_hr.pay_adjustments;
CREATE TRIGGER pay_adjustments_decider_not_subject BEFORE UPDATE ON medicuria_hr.pay_adjustments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('approved_by','stopped_by');
-- The CNPS mark of a type is as fixed as its tax mark (protect_pay_catalogue, V761).
CREATE FUNCTION medicuria_hr.allowance_cnps_mark_fixed() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'm24_immutable_record: cnps_counted is immutable on allowance_types' USING ERRCODE='integrity_constraint_violation'; END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.allowance_cnps_mark_fixed() FROM PUBLIC;
CREATE TRIGGER allowance_type_cnps_mark BEFORE UPDATE ON medicuria_hr.allowance_types
 FOR EACH ROW WHEN (NEW.cnps_counted IS DISTINCT FROM OLD.cnps_counted) EXECUTE FUNCTION medicuria_hr.allowance_cnps_mark_fixed();

-- The same rule as Domain.oldMeaning.
CREATE FUNCTION medicuria_hr.rule_set_old_meaning(p_country text,p_rules jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $f$
 SELECT p_country='CM' AND EXISTS(
  SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rules->'components')='array' THEN p_rules->'components' ELSE '[]'::jsonb END) c
  WHERE (c->>'code'='CAC' AND c->>'type' IN ('PERCENT_OF_GROSS','PERCENT_OF_BASIC')) OR (c->>'code'='IRPP' AND c->>'type'='BRACKETS' AND c->'less' IS NULL)
   OR (c->>'code' IN ('RAV','TDL') AND c->>'type'='BRACKETS'))
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.rule_set_old_meaning(text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.rule_set_old_meaning(text,jsonb) TO medicuria_hr_runtime;
-- A run made before this release may still be sent back or reversed; it is not approved.
CREATE FUNCTION medicuria_hr.refuse_old_pay_rates() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.rule_sets s WHERE (s.cell_id,s.facility_id,s.id)=(NEW.cell_id,NEW.facility_id,NEW.rule_set_id) AND medicuria_hr.rule_set_old_meaning(s.country_code::text,s.rules)) THEN
  RAISE EXCEPTION 'm24_pay_rates_old_meaning: propose the pay rates again and have them approved' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.refuse_old_pay_rates() FROM PUBLIC;
CREATE TRIGGER payroll_runs_05_rates_today BEFORE INSERT ON medicuria_hr.payroll_runs FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_old_pay_rates();
CREATE TRIGGER payroll_runs_06_rates_today BEFORE UPDATE ON medicuria_hr.payroll_runs
 FOR EACH ROW WHEN (NEW.status='APPROVED' AND OLD.status<>'APPROVED') EXECUTE FUNCTION medicuria_hr.refuse_old_pay_rates();
COMMIT;
