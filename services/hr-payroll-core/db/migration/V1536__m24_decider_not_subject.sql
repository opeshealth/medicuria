-- MEDICURIA M24 V1536: nobody decides a pay record about themselves (drawing 11-payroll.html, "Nobody approves their own request.").
-- V002 already refuses a checker who is the maker. This adds the second half of the rule: the checker or approver of an advance or court
-- deduction, a pay adjustment (allowance, overtime, change of the month), a part-month pay or a final settlement may not be the staff member
-- the record is about, even when somebody else entered it. Staff are matched by staff.user_ref, the same signed-in identity V002 binds
-- every checker column to. This is a safety rule, never a hospital setting.
-- Additive: one function and four triggers. No table, column, row, policy or grant is changed. Only the runtime role is checked, like V002.
BEGIN;

-- TG_ARGV: the decision columns of the table. Each one that changes from empty to a value is compared with the subject's identity.
CREATE FUNCTION medicuria_hr.refuse_decider_is_subject() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE n jsonb := to_jsonb(NEW); o jsonb := to_jsonb(OLD); subject uuid; col text;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 SELECT s.user_ref INTO subject FROM medicuria_hr.staff s WHERE s.id=NEW.staff_id;
 IF subject IS NULL THEN RETURN NEW; END IF; -- staff member without a sign-in cannot be the decider
 FOREACH col IN ARRAY TG_ARGV LOOP
  IF (o->>col) IS NULL AND (n->>col) IS NOT NULL AND (n->>col) = subject::text THEN
   RAISE EXCEPTION 'm24_decider_is_subject: % cannot be the staff member % is about', col, TG_TABLE_NAME USING ERRCODE='insufficient_privilege';
  END IF;
 END LOOP;
 RETURN NEW;
END $t$;

CREATE TRIGGER pay_advances_decider_not_subject BEFORE UPDATE ON medicuria_hr.pay_advances
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('decided_by','stopped_by');
CREATE TRIGGER pay_adjustments_decider_not_subject BEFORE UPDATE ON medicuria_hr.pay_adjustments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('approved_by');
CREATE TRIGGER part_month_pay_decider_not_subject BEFORE UPDATE ON medicuria_hr.part_month_pay
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('checked_by');
CREATE TRIGGER final_settlements_decider_not_subject BEFORE UPDATE ON medicuria_hr.final_settlements
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('checked_by','approved_by');

COMMIT;
