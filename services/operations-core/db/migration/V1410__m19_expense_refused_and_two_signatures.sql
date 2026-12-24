-- M19 V1410 (additive): a supplier bill can be refused, and a large one can need two signatures.
-- 1. A recorded bill (DRAFT) may be REFUSED by another person, with a reason. A refused bill was never owed: it has no journal and is never paid. The same
--    vendor bill number may be recorded again afterwards, corrected, so the unique number counts only bills that were not refused.
-- 2. The hospital limit for two signatures is the one of purchases (setting M21 two_signatures_above_minor, ships 0 = off, one approval). Above it a first
--    person signs (m19_expense_signatures) and a different person approves. PostgreSQL stamps the limit in force on the bill when it is approved, so a later
--    change of the setting never changes the meaning of an approval already given.
-- Rows stored before this migration are not changed.
BEGIN;

-- 1. Refused -----------------------------------------------------------------------------------------------------------------------------
-- The state list was an unnamed CHECK of V506: it is found by what it says, not by a guessed name.
DO $c$
DECLARE n text;
BEGIN
 FOR n IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_operations.m19_expenses'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%DRAFT%' AND pg_get_constraintdef(oid) NOT LIKE '%approved_by%' AND pg_get_constraintdef(oid) NOT LIKE '%shift_id%' LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.m19_expenses DROP CONSTRAINT %I',n);
 END LOOP;
END $c$;
ALTER TABLE medicuria_operations.m19_expenses
 ADD COLUMN refused_by uuid,
 ADD COLUMN refused_at timestamptz,
 ADD COLUMN refusal_reason varchar(240),
 ADD COLUMN signature_limit_minor bigint,
 ADD CONSTRAINT m19_expenses_status_check CHECK(status IN('DRAFT','APPROVED','PAID','REFUSED')),
 ADD CONSTRAINT m19_expense_refused_shape CHECK((status='REFUSED')=(refused_by IS NOT NULL) AND (refused_by IS NULL)=(refused_at IS NULL)
  AND (refused_by IS NULL)=(refusal_reason IS NULL) AND (refusal_reason IS NULL OR length(btrim(refusal_reason))>0)),
 ADD CONSTRAINT m19_expense_refused_by_another CHECK(refused_by IS NULL OR refused_by<>created_by),
 DROP CONSTRAINT m19_expense_shape,
 ADD CONSTRAINT m19_expense_shape CHECK(
  (status IN('DRAFT','REFUSED'))=(approved_by IS NULL) AND (approved_by IS NULL)=(approved_at IS NULL)
  AND (status='PAID')=(paid_by IS NOT NULL) AND (paid_by IS NULL)=(paid_at IS NULL) AND (paid_by IS NULL)=(journal_id IS NULL)
  AND (paid_by IS NULL)=(paid_tender_code IS NULL) AND (paid_by IS NULL)=(payment_ref IS NULL)
  AND (accrual_journal_id IS NULL)=(accrued_by IS NULL) AND (accrued_by IS NULL)=(accrued_at IS NULL)
  AND (status NOT IN('DRAFT','REFUSED') OR accrual_journal_id IS NULL));
DROP INDEX medicuria_operations.m19_expenses_vendor_bill;
CREATE UNIQUE INDEX m19_expenses_vendor_bill ON medicuria_operations.m19_expenses(cell_id,facility_id,lower(vendor_name),bill_number)
 WHERE bill_number IS NOT NULL AND status<>'REFUSED';

-- 2. The first of two signatures ---------------------------------------------------------------------------------------------------------
CREATE TABLE medicuria_operations.m19_expense_signatures(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 expense_id uuid NOT NULL,
 signer uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 threshold_minor bigint NOT NULL CHECK(threshold_minor>0),
 signed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,expense_id),
 FOREIGN KEY(cell_id,facility_id,expense_id) REFERENCES medicuria_operations.m19_expenses(cell_id,facility_id,expense_id)
);
CREATE INDEX m19_expense_signatures_signer ON medicuria_operations.m19_expense_signatures(cell_id,facility_id,signer,signed_at);
CREATE FUNCTION medicuria_operations.m19_expense_signature_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm19_expense_signature_immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.expense_id=NEW.expense_id
    AND e.status='DRAFT' AND e.created_by<>NEW.signer AND e.net_minor+e.tax_minor=NEW.amount_minor) THEN
  RAISE EXCEPTION 'm19_expense_signature_refused' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_expense_signature_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_expense_signatures
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_expense_signature_guard();

-- The steps of a bill: DRAFT->APPROVED (with the signatures the limit asks for), DRAFT->REFUSED, APPROVED->PAID. The recorded bill never changes; no delete.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_expense_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE fixed text[]:=ARRAY['status','version','approved_by','approved_at','paid_by','paid_at','paid_tender_code','payment_ref','journal_id','accrual_journal_id','accrued_by','accrued_at','shift_id',
  'refused_by','refused_at','refusal_reason','signature_limit_minor'];
 cash boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_expense_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-fixed)<>(to_jsonb(OLD)-fixed) THEN RAISE EXCEPTION 'm19_expense_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
 -- The limit stored on the bill is always the hospital's own setting at the moment of approval, never what the writer sent.
 NEW.signature_limit_minor:=OLD.signature_limit_minor;
 IF OLD.status='DRAFT' AND NEW.status='APPROVED' AND NEW.paid_by IS NULL AND NEW.paid_at IS NULL AND NEW.journal_id IS NULL THEN
  NEW.signature_limit_minor:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','two_signatures_above_minor',0);
  IF NEW.signature_limit_minor>0 AND NEW.net_minor+NEW.tax_minor>NEW.signature_limit_minor AND NOT EXISTS(
    SELECT 1 FROM medicuria_operations.m19_expense_signatures s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
     AND s.expense_id=NEW.expense_id AND s.signer<>NEW.approved_by) THEN
   RAISE EXCEPTION 'm19_expense_needs_first_signature' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status='DRAFT' AND NEW.status='REFUSED' THEN RETURN NEW; END IF;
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

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_expense_signatures ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_expense_signatures FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_expense_signatures FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_expense_signatures FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT ON medicuria_operations.m19_expense_signatures TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
