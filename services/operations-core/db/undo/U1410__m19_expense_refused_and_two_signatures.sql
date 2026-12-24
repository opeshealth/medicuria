-- MEDICURIA U1410 (operations-core) - takes V1410 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- A refusal and a first signature say who decided on money. They must not be lost: with one of them this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1410 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.m19_expenses,medicuria_operations.m19_expense_signatures IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses WHERE status='REFUSED') OR EXISTS(SELECT 1 FROM medicuria_operations.m19_expense_signatures) THEN
  RAISE EXCEPTION 'refusals or signatures are recorded: keep V1410'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_expense_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE fixed text[]:=ARRAY['status','version','approved_by','approved_at','paid_by','paid_at','paid_tender_code','payment_ref','journal_id','accrual_journal_id','accrued_by','accrued_at','shift_id'];
 cash boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_expense_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-fixed)<>(to_jsonb(OLD)-fixed) THEN RAISE EXCEPTION 'm19_expense_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='APPROVED' AND NEW.paid_by IS NULL AND NEW.paid_at IS NULL AND NEW.journal_id IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='APPROVED' AND NEW.status='PAID' AND NEW.approved_by=OLD.approved_by AND NEW.approved_at=OLD.approved_at
    AND NEW.accrual_journal_id IS NOT DISTINCT FROM OLD.accrual_journal_id AND NEW.accrued_by IS NOT DISTINCT FROM OLD.accrued_by
    AND NEW.accrued_at IS NOT DISTINCT FROM OLD.accrued_at THEN
  SELECT t.kind='CASH' INTO cash FROM medicuria_operations.m19_tender_types t
   WHERE t.cell_id=NEW.cell_id AND t.facility_id=NEW.facility_id AND t.code=NEW.paid_tender_code;
  IF COALESCE(cash,false)<>(NEW.shift_id IS NOT NULL) THEN RAISE EXCEPTION 'm19_expense_cash_names_drawer' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.shift_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_shifts s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
     AND s.shift_id=NEW.shift_id AND s.status='OPEN' AND s.cashier_id=NEW.paid_by AND s.currency=NEW.currency) THEN
   RAISE EXCEPTION 'm19_expense_drawer_not_open' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
DROP TABLE medicuria_operations.m19_expense_signatures;
DROP FUNCTION medicuria_operations.m19_expense_signature_guard();
DROP INDEX medicuria_operations.m19_expenses_vendor_bill;
CREATE UNIQUE INDEX m19_expenses_vendor_bill ON medicuria_operations.m19_expenses(cell_id,facility_id,lower(vendor_name),bill_number) WHERE bill_number IS NOT NULL;
ALTER TABLE medicuria_operations.m19_expenses
 DROP CONSTRAINT m19_expense_shape,
 DROP CONSTRAINT m19_expenses_status_check,
 DROP CONSTRAINT m19_expense_refused_shape,
 DROP CONSTRAINT m19_expense_refused_by_another,
 DROP COLUMN refused_by,DROP COLUMN refused_at,DROP COLUMN refusal_reason,DROP COLUMN signature_limit_minor,
 ADD CONSTRAINT m19_expenses_status_check CHECK(status IN('DRAFT','APPROVED','PAID')),
 ADD CONSTRAINT m19_expense_shape CHECK(
 (status='DRAFT')=(approved_by IS NULL) AND (approved_by IS NULL)=(approved_at IS NULL)
 AND (status='PAID')=(paid_by IS NOT NULL) AND (paid_by IS NULL)=(paid_at IS NULL) AND (paid_by IS NULL)=(journal_id IS NULL)
 AND (paid_by IS NULL)=(paid_tender_code IS NULL) AND (paid_by IS NULL)=(payment_ref IS NULL)
 AND (accrual_journal_id IS NULL)=(accrued_by IS NULL) AND (accrued_by IS NULL)=(accrued_at IS NULL)
 AND (status<>'DRAFT' OR accrual_journal_id IS NULL));
COMMIT;
