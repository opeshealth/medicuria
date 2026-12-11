-- M19 V506: vendor bills and operating expenses (owner's billing screen "Vendor Bills & Expenses"). A bill is recorded as DRAFT against an ACTIVE
-- ledger account of type EXPENSE, approved by a second person (maker-checker: never the person who recorded it) and then paid. Paying posts one
-- balanced journal: Dr the expense account (net + tax, the full cost to the hospital), Cr the ledger account of the tender used (bank, mobile money,
-- central cash). Nothing is posted before payment. Each bill gets its own gap-free voucher number. A bill never disappears and never goes backwards.
BEGIN;
ALTER TABLE medicuria_operations.m19_counters DROP CONSTRAINT IF EXISTS m19_counters_kind_check;
ALTER TABLE medicuria_operations.m19_counters ADD CONSTRAINT m19_counters_kind_check CHECK(kind IN('INVOICE','RECEIPT','DEPOSIT','EXPENSE'));
ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT IF EXISTS m19_journals_kind_check;
ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check
 CHECK(kind IN('CHARGE_POST','CHARGE_REVERSAL','PAYMENT','REFUND','PAYER_ALLOCATION','PAYER_ALLOCATION_RELEASE','PAYER_SETTLEMENT','DEPOSIT','EXPENSE_PAYMENT'));

CREATE TABLE IF NOT EXISTS medicuria_operations.m19_expenses(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 expense_id uuid NOT NULL,
 voucher_number bigint NOT NULL,
 vendor_name varchar(160) NOT NULL CHECK(length(btrim(vendor_name))>0),
 bill_number varchar(60),
 category_code varchar(40) NOT NULL,
 description varchar(240) NOT NULL CHECK(length(btrim(description))>0),
 bill_date timestamptz,
 due_date timestamptz,
 net_minor bigint NOT NULL CHECK(net_minor>0),
 tax_minor bigint NOT NULL DEFAULT 0 CHECK(tax_minor>=0),
 currency char(3) NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','APPROVED','PAID')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,
 paid_by uuid,paid_at timestamptz,
 paid_tender_code varchar(40),payment_ref varchar(160),
 journal_id uuid,
 PRIMARY KEY(cell_id,facility_id,expense_id),
 UNIQUE(cell_id,facility_id,voucher_number),
 FOREIGN KEY(cell_id,facility_id,category_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id),
 CONSTRAINT m19_expense_dates CHECK(due_date IS NULL OR bill_date IS NULL OR due_date>=bill_date),
 CONSTRAINT m19_expense_total CHECK(net_minor+tax_minor>0),
 CONSTRAINT m19_expense_shape CHECK(
  (status='DRAFT')=(approved_by IS NULL) AND (approved_by IS NULL)=(approved_at IS NULL)
  AND (status='PAID')=(paid_by IS NOT NULL) AND (paid_by IS NULL)=(paid_at IS NULL) AND (paid_by IS NULL)=(journal_id IS NULL)
  AND (paid_by IS NULL)=(paid_tender_code IS NULL) AND (paid_by IS NULL)=(payment_ref IS NULL)),
 CONSTRAINT m19_expense_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
-- One vendor bill number is recorded once per vendor (a bill without a vendor number is identified by its voucher only).
CREATE UNIQUE INDEX IF NOT EXISTS m19_expenses_vendor_bill ON medicuria_operations.m19_expenses(cell_id,facility_id,lower(vendor_name),bill_number) WHERE bill_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS m19_expenses_category ON medicuria_operations.m19_expenses(cell_id,facility_id,category_code);
CREATE INDEX IF NOT EXISTS m19_expenses_journal ON medicuria_operations.m19_expenses(cell_id,facility_id,journal_id);
CREATE INDEX IF NOT EXISTS m19_expenses_status ON medicuria_operations.m19_expenses(cell_id,facility_id,status,created_at DESC);

-- Only DRAFT->APPROVED and APPROVED->PAID, each changing only its own columns; the recorded bill itself never changes; no delete.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_expense_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE fixed text[]:=ARRAY['status','version','approved_by','approved_at','paid_by','paid_at','paid_tender_code','payment_ref','journal_id'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_expense_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-fixed)<>(to_jsonb(OLD)-fixed) THEN RAISE EXCEPTION 'm19_expense_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='APPROVED' AND NEW.paid_by IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='APPROVED' AND NEW.status='PAID' AND NEW.approved_by=OLD.approved_by AND NEW.approved_at=OLD.approved_at THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
DROP TRIGGER IF EXISTS m19_expense_guard ON medicuria_operations.m19_expenses;
CREATE TRIGGER m19_expense_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_expenses FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_expense_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_expenses ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_expenses FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_expenses FROM PUBLIC;
 DROP POLICY IF EXISTS operations_scoped_domain ON medicuria_operations.m19_expenses;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_expenses FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_expenses TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
