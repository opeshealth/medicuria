-- M19 V512: supplier bills are recognised when approved, not only when paid (billing fault 3).
-- Approving a bill (a second person) posts Dr the expense account / Cr SUPPLIER_PAYABLE (SYSCOHADA 4011, a new system-account
-- role the hospital maps under maker-checker; until mapped, approval with accrual on fails closed). Paying then posts
-- Dr SUPPLIER_PAYABLE / Cr the tender's account. With the facility setting expense_accrual_on_approval=0 the bill keeps the
-- legacy posting at payment (Dr expense / Cr tender). A bill approved before this migration (no accrual journal) is paid the
-- legacy way, so nothing already approved is stranded. The bill itself never changes; corrections are reversing entries.
BEGIN;
ALTER TABLE medicuria_operations.m19_system_accounts DROP CONSTRAINT m19_system_accounts_role_check;
ALTER TABLE medicuria_operations.m19_system_accounts ADD CONSTRAINT m19_system_accounts_role_check
 CHECK(role IN('PATIENT_RECEIVABLE','PAYER_RECEIVABLE','PAYER_SETTLEMENT_CLEARING','TAX_PAYABLE','PATIENT_DEPOSITS','SUPPLIER_PAYABLE'));

DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),',')) WHERE def LIKE '{%}'
  UNION SELECT 'EXPENSE_ACCRUAL') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'EXPENSE_PAYMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

ALTER TABLE medicuria_operations.m19_expenses ADD COLUMN accrual_journal_id uuid;
ALTER TABLE medicuria_operations.m19_expenses ADD COLUMN accrued_by uuid;
ALTER TABLE medicuria_operations.m19_expenses ADD COLUMN accrued_at timestamptz;
ALTER TABLE medicuria_operations.m19_expenses ADD FOREIGN KEY(cell_id,facility_id,accrual_journal_id)
 REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id);
ALTER TABLE medicuria_operations.m19_expenses DROP CONSTRAINT m19_expense_shape;
ALTER TABLE medicuria_operations.m19_expenses ADD CONSTRAINT m19_expense_shape CHECK(
 (status='DRAFT')=(approved_by IS NULL) AND (approved_by IS NULL)=(approved_at IS NULL)
 AND (status='PAID')=(paid_by IS NOT NULL) AND (paid_by IS NULL)=(paid_at IS NULL) AND (paid_by IS NULL)=(journal_id IS NULL)
 AND (paid_by IS NULL)=(paid_tender_code IS NULL) AND (paid_by IS NULL)=(payment_ref IS NULL)
 AND (accrual_journal_id IS NULL)=(accrued_by IS NULL) AND (accrued_by IS NULL)=(accrued_at IS NULL)
 AND (status='DRAFT')=(accrual_journal_id IS NULL));

CREATE INDEX m19_expenses_accrual_journal ON medicuria_operations.m19_expenses(cell_id,facility_id,accrual_journal_id);

CREATE OR REPLACE FUNCTION medicuria_operations.m19_expense_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE fixed text[]:=ARRAY['status','version','approved_by','approved_at','paid_by','paid_at','paid_tender_code','payment_ref','journal_id','accrual_journal_id','accrued_by','accrued_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_expense_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-fixed)<>(to_jsonb(OLD)-fixed) THEN RAISE EXCEPTION 'm19_expense_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='APPROVED' AND NEW.paid_by IS NULL AND NEW.paid_at IS NULL AND NEW.journal_id IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='APPROVED' AND NEW.status='PAID' AND NEW.approved_by=OLD.approved_by AND NEW.approved_at=OLD.approved_at
    AND NEW.accrual_journal_id IS NOT DISTINCT FROM OLD.accrual_journal_id AND NEW.accrued_by IS NOT DISTINCT FROM OLD.accrued_by
    AND NEW.accrued_at IS NOT DISTINCT FROM OLD.accrued_at THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
COMMIT;
