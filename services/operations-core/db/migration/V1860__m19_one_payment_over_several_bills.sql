-- MEDICURIA V1860 (M19, additive): one payment of a patient over several bills. The cashier takes one amount in one way of paying; the service writes one
-- payment per bill, as before (its own receipt row, journal, audit and outbox event, so each department still sees its own bill paid), and all of them
-- carry one group. The patient gets one paper: the receipt of the group, numbered with the first receipt of the group.
-- 1. m19_payment_groups: what the cashier took, written once and never changed.
-- 2. m19_payments.group_id: the group of a payment; empty for a payment taken on one bill. The payment guard (V122) freezes it like every column it does not name.
-- 3. The database holds the same rules as the service: a payment of a group has the group's currency and way of paying, the payments of a group never
--    add up to more than the group, and at the end of the transaction they add up to exactly the group.
-- 4. One transaction number (mobile money, card, bank) pays the whole group: V1320 gives a number to one receipt, so the payments of one group may share
--    theirs. A number already used outside the group is refused as before.
BEGIN;
CREATE TABLE medicuria_operations.m19_payment_groups(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 group_id uuid NOT NULL,
 business_key varchar(100) NOT NULL CHECK(length(btrim(business_key))>0),
 request_hash char(64) NOT NULL,
 patient_ref uuid NOT NULL,
 currency char(3) NOT NULL,
 tender_code varchar(40) NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 received_minor bigint CHECK(received_minor IS NULL OR received_minor>=amount_minor),   -- cash given; change = received - amount
 external_ref varchar(120),
 shift_id uuid,
 bill_count integer NOT NULL CHECK(bill_count BETWEEN 1 AND 20),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,group_id),
 UNIQUE(cell_id,facility_id,business_key),          -- one intent of the cashier is one group: a repeat never takes the money twice
 FOREIGN KEY(cell_id,facility_id,shift_id) REFERENCES medicuria_operations.m19_shifts(cell_id,facility_id,shift_id),
 FOREIGN KEY(cell_id,facility_id,tender_code) REFERENCES medicuria_operations.m19_tender_types(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code)
);
CREATE INDEX m19_payment_groups_shift ON medicuria_operations.m19_payment_groups(cell_id,facility_id,shift_id);
CREATE INDEX m19_payment_groups_tender ON medicuria_operations.m19_payment_groups(cell_id,facility_id,tender_code);
CREATE INDEX m19_payment_groups_currency ON medicuria_operations.m19_payment_groups(cell_id,facility_id,currency);
CREATE TRIGGER m19_payment_groups_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_payment_groups
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_payment_groups_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_payment_groups
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

ALTER TABLE medicuria_operations.m19_payments ADD COLUMN group_id uuid;
ALTER TABLE medicuria_operations.m19_payments ADD CONSTRAINT m19_payments_group_fk
 FOREIGN KEY(cell_id,facility_id,group_id) REFERENCES medicuria_operations.m19_payment_groups(cell_id,facility_id,group_id);
CREATE INDEX m19_payments_group ON medicuria_operations.m19_payments(cell_id,facility_id,group_id);

-- A payment of a group: the group's currency, way of paying and patient, confirmed at once (no payment of a group waits for an operator), and never
-- more than the group took. The group row is locked, so two writers take turns.
CREATE FUNCTION medicuria_operations.m19_payment_group_member() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE g medicuria_operations.m19_payment_groups%ROWTYPE; taken bigint; members integer;
BEGIN
 IF NEW.group_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO g FROM medicuria_operations.m19_payment_groups WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND group_id=NEW.group_id FOR UPDATE;
 IF NOT FOUND OR g.currency<>NEW.currency OR g.tender_code<>NEW.tender_code OR g.external_ref IS DISTINCT FROM NEW.external_ref
   OR g.shift_id IS DISTINCT FROM NEW.shift_id OR g.created_by<>NEW.created_by THEN
  RAISE EXCEPTION 'm19_payment_group_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id
   WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.invoice_id=NEW.invoice_id AND ac.patient_ref=g.patient_ref) THEN
  RAISE EXCEPTION 'm19_payment_group_other_patient' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT COALESCE(sum(amount_minor),0),count(*) INTO taken,members FROM medicuria_operations.m19_payments
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND group_id=NEW.group_id;
 IF taken+NEW.amount_minor>g.amount_minor OR members>=g.bill_count
   OR EXISTS(SELECT 1 FROM medicuria_operations.m19_payments WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND group_id=NEW.group_id AND invoice_id=NEW.invoice_id) THEN
  RAISE EXCEPTION 'm19_payment_group_overdrawn' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_payment_group_member BEFORE INSERT ON medicuria_operations.m19_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_payment_group_member();

-- At the end of the transaction a group is whole: its payments are all confirmed and add up to what the cashier took, on as many bills as it names.
CREATE FUNCTION medicuria_operations.m19_payment_group_whole() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE taken bigint; members integer; open_ones integer;
BEGIN
 SELECT COALESCE(sum(amount_minor),0),count(*),count(*) FILTER(WHERE status<>'CONFIRMED') INTO taken,members,open_ones FROM medicuria_operations.m19_payments
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND group_id=NEW.group_id;
 IF taken<>NEW.amount_minor OR members<>NEW.bill_count OR open_ones<>0 THEN
  RAISE EXCEPTION 'm19_payment_group_not_whole' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m19_payment_group_whole AFTER INSERT ON medicuria_operations.m19_payment_groups
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_payment_group_whole();

-- The transaction number of a payment: free as in V1320, or the number its own group already carries.
CREATE FUNCTION medicuria_operations.m19_payment_transaction_number_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.group_id IS NOT NULL AND NEW.external_ref IS NOT NULL AND EXISTS(SELECT 1 FROM medicuria_operations.m19_payments p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.group_id=NEW.group_id AND p.tender_code=NEW.tender_code
   AND medicuria_operations.m19_transaction_key(p.external_ref)=medicuria_operations.m19_transaction_key(NEW.external_ref)) THEN RETURN NEW; END IF;
 IF medicuria_operations.m19_transaction_number_used(NEW.cell_id,NEW.facility_id,NEW.tender_code,NEW.external_ref) THEN
  RAISE EXCEPTION 'm19_external_ref_reused' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
DROP TRIGGER m19_payment_transaction_number ON medicuria_operations.m19_payments;
CREATE TRIGGER m19_payment_transaction_number BEFORE INSERT ON medicuria_operations.m19_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_payment_transaction_number_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_payment_groups ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_payment_groups FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_payment_groups FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_payment_groups FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 -- UPDATE only so that the payment trigger may lock the group row (SELECT ... FOR UPDATE needs it, as on m19_payments and m19_shifts in V122); the
 -- append-only trigger above still refuses every change of a row.
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_payment_groups TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
