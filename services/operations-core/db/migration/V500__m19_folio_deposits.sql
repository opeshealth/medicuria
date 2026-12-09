-- M19 V500: advance deposits on a patient folio (owner's 8 December folio screen). A deposit is money the patient leaves before the bill:
-- Dr the tender's ledger account, Cr the hospital's PATIENT_DEPOSITS account (a new system-account role, set by the hospital under maker-checker;
-- until it is set a deposit is refused, nothing is assumed). Cash deposits go into the cashier's own open drawer and count in its expected cash.
-- Deposit receipts have their own gap-free number. Applying a deposit to an invoice is not part of this migration.
BEGIN;
ALTER TABLE medicuria_operations.m19_system_accounts DROP CONSTRAINT m19_system_accounts_role_check;
ALTER TABLE medicuria_operations.m19_system_accounts ADD CONSTRAINT m19_system_accounts_role_check
 CHECK(role IN('PATIENT_RECEIVABLE','PAYER_RECEIVABLE','PAYER_SETTLEMENT_CLEARING','TAX_PAYABLE','PATIENT_DEPOSITS'));
ALTER TABLE medicuria_operations.m19_counters DROP CONSTRAINT m19_counters_kind_check;
ALTER TABLE medicuria_operations.m19_counters ADD CONSTRAINT m19_counters_kind_check CHECK(kind IN('INVOICE','RECEIPT','DEPOSIT'));
ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check
 CHECK(kind IN('CHARGE_POST','CHARGE_REVERSAL','PAYMENT','REFUND','PAYER_ALLOCATION','PAYER_ALLOCATION_RELEASE','PAYER_SETTLEMENT','DEPOSIT'));

CREATE TABLE medicuria_operations.m19_folio_deposits(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 deposit_id uuid NOT NULL,
 account_id uuid NOT NULL,
 receipt_number bigint NOT NULL,
 tender_code varchar(40) NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 applied_minor bigint NOT NULL DEFAULT 0 CHECK(applied_minor>=0 AND applied_minor<=amount_minor),
 currency char(3) NOT NULL,
 shift_id uuid,
 external_ref varchar(120),
 note varchar(240),
 journal_id uuid NOT NULL,
 received_by uuid NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,deposit_id),
 UNIQUE(cell_id,facility_id,receipt_number),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id)
);
CREATE INDEX m19_deposits_account ON medicuria_operations.m19_folio_deposits(cell_id,facility_id,account_id);
CREATE INDEX m19_deposits_shift ON medicuria_operations.m19_folio_deposits(cell_id,facility_id,shift_id) WHERE shift_id IS NOT NULL;
-- A recorded deposit never changes its amount, tender or folio; only applied_minor may grow.
CREATE FUNCTION medicuria_operations.m19_deposit_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-'applied_minor')<>(to_jsonb(OLD)-'applied_minor') OR NEW.applied_minor<OLD.applied_minor THEN
  RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_deposit_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_folio_deposits FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_deposit_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_folio_deposits ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_folio_deposits FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_folio_deposits FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_folio_deposits FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_folio_deposits TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
