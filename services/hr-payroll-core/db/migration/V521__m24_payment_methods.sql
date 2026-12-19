-- M24 V521 (additive): payment method per person and per payment instruction (bank transfer, mobile money or cash).
-- A method change rides on the existing two-person payment account change (V003): the method and, for a bank, the bank
-- file layout are part of the requested content and immutable like the token. When the change is approved, the current
-- account takes the method from that approved change, and every new payment instruction copies the method of the account it
-- pays, so the method is fixed per instruction. Whether cash is allowed is the facility setting cash_payment_allowed,
-- stamped on the change row. Existing rows keep BANK, which is how they were paid. Apply after V520.
BEGIN;
ALTER TABLE medicuria_hr.payment_account_changes
 ADD COLUMN method varchar(12) NOT NULL DEFAULT 'BANK' CHECK(method IN ('BANK','MOBILE_MONEY','CASH')),
 ADD COLUMN bank_layout_id uuid,
 ADD COLUMN cash_allowed boolean NOT NULL DEFAULT true,
 ADD CONSTRAINT account_change_layout FOREIGN KEY(cell_id,facility_id,bank_layout_id) REFERENCES medicuria_hr.bank_file_layouts(cell_id,facility_id,id),
 ADD CONSTRAINT account_change_layout_only_bank CHECK(bank_layout_id IS NULL OR method='BANK'),
 ADD CONSTRAINT account_change_cash_allowed CHECK(method<>'CASH' OR cash_allowed);
CREATE INDEX account_changes_layout ON medicuria_hr.payment_account_changes(cell_id,facility_id,bank_layout_id);
CREATE FUNCTION medicuria_hr.protect_account_change_method() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF (NEW.method,NEW.bank_layout_id,NEW.cash_allowed) IS DISTINCT FROM (OLD.method,OLD.bank_layout_id,OLD.cash_allowed)
 THEN RAISE EXCEPTION 'm24_immutable_record: the requested payment method is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER account_changes_method_protect BEFORE UPDATE ON medicuria_hr.payment_account_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_account_change_method();
REVOKE ALL ON FUNCTION medicuria_hr.protect_account_change_method() FROM PUBLIC;

ALTER TABLE medicuria_hr.payment_accounts
 ADD COLUMN method varchar(12) NOT NULL DEFAULT 'BANK' CHECK(method IN ('BANK','MOBILE_MONEY','CASH')),
 ADD COLUMN bank_layout_id uuid,
 ADD CONSTRAINT payment_account_layout FOREIGN KEY(cell_id,facility_id,bank_layout_id) REFERENCES medicuria_hr.bank_file_layouts(cell_id,facility_id,id);
CREATE INDEX payment_accounts_layout ON medicuria_hr.payment_accounts(cell_id,facility_id,bank_layout_id);
-- the runtime never chooses the method of the current account: it is copied from the approved change being applied (runs after 01_gate)
CREATE FUNCTION medicuria_hr.account_method_from_change() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE c record;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 SELECT method,bank_layout_id INTO c FROM medicuria_hr.payment_account_changes
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND staff_id=NEW.staff_id AND account_token=NEW.account_token AND account_mask=NEW.account_mask
    AND status='APPROVED' AND decided_by=medicuria_hr.session_actor()
  ORDER BY decided_at DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'm24_maker_checker: no approved change carries this account' USING ERRCODE='insufficient_privilege'; END IF;
 NEW.method:=c.method; NEW.bank_layout_id:=c.bank_layout_id;
 RETURN NEW;
END $t$;
CREATE TRIGGER payment_accounts_02_method BEFORE INSERT OR UPDATE ON medicuria_hr.payment_accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.account_method_from_change();
REVOKE ALL ON FUNCTION medicuria_hr.account_method_from_change() FROM PUBLIC;

ALTER TABLE medicuria_hr.payment_instructions
 ADD COLUMN method varchar(12) NOT NULL DEFAULT 'BANK' CHECK(method IN ('BANK','MOBILE_MONEY','CASH')),
 ADD COLUMN bank_layout_id uuid,
 ADD CONSTRAINT instruction_layout FOREIGN KEY(cell_id,facility_id,bank_layout_id) REFERENCES medicuria_hr.bank_file_layouts(cell_id,facility_id,id);
CREATE INDEX instructions_run_method ON medicuria_hr.payment_instructions(cell_id,facility_id,run_id,method);
CREATE INDEX instructions_layout ON medicuria_hr.payment_instructions(cell_id,facility_id,bank_layout_id);
CREATE FUNCTION medicuria_hr.instruction_method_from_account() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE c record;
BEGIN
 SELECT method,bank_layout_id INTO c FROM medicuria_hr.payment_accounts WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND staff_id=NEW.staff_id;
 IF FOUND THEN NEW.method:=c.method; NEW.bank_layout_id:=c.bank_layout_id; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER payment_instructions_03_method BEFORE INSERT ON medicuria_hr.payment_instructions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.instruction_method_from_account();
CREATE FUNCTION medicuria_hr.protect_instruction_method() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF (NEW.method,NEW.bank_layout_id) IS DISTINCT FROM (OLD.method,OLD.bank_layout_id)
 THEN RAISE EXCEPTION 'm24_immutable_record: an instruction''s payment method is fixed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER instructions_method_protect BEFORE UPDATE ON medicuria_hr.payment_instructions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_instruction_method();
REVOKE ALL ON FUNCTION medicuria_hr.account_method_from_change(),medicuria_hr.instruction_method_from_account(),medicuria_hr.protect_instruction_method() FROM PUBLIC;

SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
