-- MEDICURIA V1880 (M19, additive): who pays a supplier bill, who banks the cash, and the lock of a month.
-- 1. The person who pays a supplier bill is another person than the one who recorded it and the one who approved it, while the hospital setting
--    supplier_bill_payer_separate is 1 (it ships 1). The rule in force is stamped on the bill when it is paid, always from the setting and never
--    from what the writer sent; the check reads the stamp. Bills paid before today are not judged again (NOT VALID): a payment is never edited.
-- 2. The counted cash of a CLOSED shift is carried to the bank once: the transfer names the shift, is a bank deposit out of a cash account in the
--    currency of the shift, and is never more than what was counted.
-- 3. A month is locked, and a locked month is opened again, through a step that one person asks and another confirms. The lock may be done by one
--    person only while month_lock_second_person is 0 (it ships 1); opening again always takes two people and a reason. The steps are only ever
--    added to; the row of the month keeps who locked it and, when it was opened again, who and when. Nothing already posted changes, and the
--    stored copies of statements already issued stay as issued.
-- Which jobs may do each of these (supplier_bill_payer, cash_banking_by, month_lock_by) is told from the verified rights in the service: the
-- database does not know a job. No amount and no journal changes. Needs V1326 (hospital_setting) and V1410. Undo: U1880.
BEGIN;
SET LOCAL lock_timeout='10s';

-- 1. The payer of a supplier bill ---------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_operations.m19_expenses ADD COLUMN payer_single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_expenses.payer_single_person_allowed IS 'M19 supplier_bill_payer_separate was 0 when the bill was paid';
-- Named z_: it runs after the guard of the table, which has already refused a writer who sent the stamp.
CREATE FUNCTION medicuria_operations.m19_expense_payer_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.payer_single_person_allowed:=false; RETURN NEW; END IF;
 NEW.payer_single_person_allowed:=OLD.payer_single_person_allowed;
 IF OLD.paid_by IS NULL AND NEW.paid_by IS NOT NULL THEN
  NEW.payer_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','supplier_bill_payer_separate',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_expense_payer_rule() FROM PUBLIC;
CREATE TRIGGER z_m19_expense_payer_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_expenses
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_expense_payer_rule();
ALTER TABLE medicuria_operations.m19_expenses ADD CONSTRAINT m19_expense_payer_is_another
 CHECK(paid_by IS NULL OR payer_single_person_allowed OR (paid_by<>created_by AND (approved_by IS NULL OR paid_by<>approved_by))) NOT VALID;

-- 2. The counted cash of a closed shift goes to the bank once --------------------------------------------------------------------------------
ALTER TABLE medicuria_operations.m19_treasury_transfers
 ADD COLUMN banked_shift_id uuid,
 ADD CONSTRAINT m19_transfer_banked_shift FOREIGN KEY(cell_id,facility_id,banked_shift_id) REFERENCES medicuria_operations.m19_shifts(cell_id,facility_id,shift_id),
 ADD CONSTRAINT m19_transfer_one_shift CHECK(banked_shift_id IS NULL OR (shift_id IS NULL AND kind='BANK_DEPOSIT'));
CREATE UNIQUE INDEX m19_transfers_banked_once ON medicuria_operations.m19_treasury_transfers(cell_id,facility_id,banked_shift_id) WHERE banked_shift_id IS NOT NULL;
CREATE FUNCTION medicuria_operations.m19_banked_shift_check() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.banked_shift_id IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_shifts s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.shift_id=NEW.banked_shift_id
    AND s.status='CLOSED' AND s.currency=NEW.currency AND s.counted_cash_minor IS NOT NULL AND NEW.amount_minor<=s.counted_cash_minor) THEN
  RAISE EXCEPTION 'm19_transfer_more_than_counted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=NEW.cell_id AND t.facility_id=NEW.facility_id
    AND t.kind='CASH' AND t.ledger_account_code=NEW.from_account_code) THEN
  RAISE EXCEPTION 'm19_transfer_drawer_holds_cash' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_banked_shift_check() FROM PUBLIC;
CREATE TRIGGER m19_banked_shift_check BEFORE INSERT ON medicuria_operations.m19_treasury_transfers
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_banked_shift_check();

-- 3. The lock of a month and its opening again ----------------------------------------------------------------------------------------------
CREATE TABLE medicuria_operations.m19_period_lock_steps(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,step_id uuid NOT NULL,
 period varchar(7) NOT NULL CHECK(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 kind varchar(6) NOT NULL CHECK(kind IN('LOCK','REOPEN')),
 reason varchar(240),
 status varchar(9) NOT NULL DEFAULT 'ASKED' CHECK(status IN('ASKED','CONFIRMED','REFUSED')),
 asked_by uuid NOT NULL,asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,decided_at timestamptz,decision_note varchar(240),
 single_person_allowed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(cell_id,facility_id,step_id),
 CONSTRAINT m19_pls_reason CHECK(kind='LOCK' OR length(btrim(reason))>0),
 CONSTRAINT m19_pls_shape CHECK((status='ASKED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 -- Opening a month again always takes two people; the lock takes two unless the hospital's rule, stamped on the step, says one.
 CONSTRAINT m19_pls_mc CHECK(decided_by IS NULL OR decided_by<>asked_by OR (kind='LOCK' AND single_person_allowed))
);
COMMENT ON COLUMN medicuria_operations.m19_period_lock_steps.single_person_allowed IS 'M19 month_lock_second_person was 0 when the lock was asked';
CREATE UNIQUE INDEX m19_pls_one_waiting ON medicuria_operations.m19_period_lock_steps(cell_id,facility_id,period) WHERE status='ASKED';
CREATE INDEX m19_pls_recent ON medicuria_operations.m19_period_lock_steps(cell_id,facility_id,asked_at DESC);
CREATE FUNCTION medicuria_operations.m19_period_lock_step_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE keep text[]:=ARRAY['status','decided_by','decided_at','decision_note'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_period_step_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  -- The rule stored on the step is always the hospital's own setting at the moment of asking, never what the writer sent.
  NEW.single_person_allowed:=NEW.kind='LOCK' AND medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','month_lock_second_person',1)=0;
  NEW.status:='ASKED';NEW.decided_by:=NULL;NEW.decided_at:=NULL;NEW.decision_note:=NULL;
  RETURN NEW;
 END IF;
 IF OLD.status<>'ASKED' OR NEW.status NOT IN('CONFIRMED','REFUSED') OR (to_jsonb(NEW)-keep)<>(to_jsonb(OLD)-keep) THEN
  RAISE EXCEPTION 'm19_period_step_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_period_lock_step_guard() FROM PUBLIC;
CREATE TRIGGER m19_period_lock_step_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_period_lock_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_period_lock_step_guard();

ALTER TABLE medicuria_operations.m19_ledger_periods
 ADD COLUMN lock_step_id uuid,
 ADD COLUMN reopened_by uuid,ADD COLUMN reopened_at timestamptz,ADD COLUMN reopen_step_id uuid,
 ADD CONSTRAINT m19_period_reopened_shape CHECK((reopened_by IS NULL)=(reopened_at IS NULL) AND (reopened_by IS NULL)=(reopen_step_id IS NULL));
-- A month is locked, opened again or locked again only with a step of that kind for that month confirmed in the same transaction.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_ledger_period_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE wanted text;step uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_ledger_period_locked_forever' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.reopened_at IS NOT NULL THEN RAISE EXCEPTION 'm19_ledger_period_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
  wanted:='LOCK';step:=NEW.lock_step_id;
 ELSIF OLD.reopened_at IS NULL AND NEW.reopened_at IS NOT NULL
    AND (to_jsonb(NEW)-ARRAY['reopened_by','reopened_at','reopen_step_id'])=(to_jsonb(OLD)-ARRAY['reopened_by','reopened_at','reopen_step_id']) THEN
  wanted:='REOPEN';step:=NEW.reopen_step_id;
 ELSIF OLD.reopened_at IS NOT NULL AND NEW.reopened_at IS NULL AND NEW.period=OLD.period AND NEW.cell_id=OLD.cell_id AND NEW.facility_id=OLD.facility_id
    AND NEW.lock_step_id IS DISTINCT FROM OLD.lock_step_id THEN
  wanted:='LOCK';step:=NEW.lock_step_id;
 ELSE
  RAISE EXCEPTION 'm19_ledger_period_locked_forever' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF step IS NULL OR NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_period_lock_steps q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id
    AND q.step_id=step AND q.period=NEW.period AND q.kind=wanted AND q.status='CONFIRMED' AND q.decided_at>=transaction_timestamp()) THEN
  RAISE EXCEPTION 'm19_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
DROP TRIGGER m19_ledger_period_guard ON medicuria_operations.m19_ledger_periods;
CREATE TRIGGER m19_ledger_period_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_ledger_periods
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_ledger_period_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_period_lock_steps ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_period_lock_steps FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_period_lock_steps FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_period_lock_steps FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_period_lock_steps TO medicuria_operations_runtime;
 -- The guard above lets through only the opening again and the new lock of a month.
 GRANT UPDATE ON medicuria_operations.m19_ledger_periods TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
