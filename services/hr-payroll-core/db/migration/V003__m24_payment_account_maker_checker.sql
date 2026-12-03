-- MEDICURIA M24 V003: salary payment-account changes are maker-checker, append-only and DB-bound.
-- Before this migration one holder of m24:contract_manage could overwrite where a salary is paid (upsert, history lost).
-- Now: a change is REQUESTED by one person, APPROVED/REJECTED by a different authenticated person, and payment_accounts (the CURRENT approved
-- account used for payment instructions) can only be written by the runtime role when it exactly matches an APPROVED, not-yet-applied change decided by the
-- session actor. Every request stays as append-only history (previous accounts are never overwritten or deleted).
-- Bank details are never stored: token is an opaque vault reference, mask is display only. Requires V001 and V002 (bind_maker_checker, session_actor).
BEGIN;
CREATE TABLE medicuria_hr.payment_account_changes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 account_token varchar(120) NOT NULL CHECK(length(btrim(account_token))>=8),
 account_mask varchar(20) NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('REQUESTED','APPROVED','REJECTED')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, decision_note varchar(300), applied_at timestamptz,
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT account_change_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT account_change_decided CHECK((status='REQUESTED')=(decided_by IS NULL)),
 CONSTRAINT account_change_applied_only_if_approved CHECK(applied_at IS NULL OR status='APPROVED'));
CREATE UNIQUE INDEX one_open_account_change ON medicuria_hr.payment_account_changes (cell_id,facility_id,staff_id) WHERE status='REQUESTED';
CREATE INDEX account_changes_staff ON medicuria_hr.payment_account_changes (cell_id,facility_id,staff_id,created_at);

-- the requested content is immutable; only the decision fields move, once, forward; never deleted
CREATE FUNCTION medicuria_hr.protect_account_change() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: payment account history is append-only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.staff_id IS DISTINCT FROM OLD.staff_id OR NEW.account_token IS DISTINCT FROM OLD.account_token OR NEW.account_mask IS DISTINCT FROM OLD.account_mask
    OR NEW.requested_by IS DISTINCT FROM OLD.requested_by OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR (OLD.status<>'REQUESTED' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.decided_at IS DISTINCT FROM OLD.decided_at))
    OR (OLD.applied_at IS NOT NULL AND NEW.applied_at IS DISTINCT FROM OLD.applied_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: payment account change content and decisions are immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER account_changes_protect BEFORE UPDATE OR DELETE ON medicuria_hr.payment_account_changes FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_account_change();
CREATE TRIGGER account_changes_01_bind_actor BEFORE INSERT OR UPDATE ON medicuria_hr.payment_account_changes FOR EACH ROW
 EXECUTE FUNCTION medicuria_hr.bind_maker_checker('requested_by','decided_by');

-- the current account can only be set from an approved, unapplied change decided by the session actor (runtime role); the change is marked applied
CREATE FUNCTION medicuria_hr.gate_current_account() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid; chg uuid;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT id INTO chg FROM medicuria_hr.payment_account_changes
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND staff_id=NEW.staff_id AND account_token=NEW.account_token AND account_mask=NEW.account_mask
    AND status='APPROVED' AND (applied_at IS NULL OR (TG_OP='UPDATE' AND applied_at=now())) AND decided_by=actor AND requested_by<>actor AND NEW.set_by=requested_by
  ORDER BY decided_at DESC LIMIT 1 FOR UPDATE;
 IF chg IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: a payment account can only be set from an approved change decided by the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE medicuria_hr.payment_account_changes SET applied_at=now() WHERE id=chg AND applied_at IS NULL;   -- an upsert fires the INSERT and then the UPDATE trigger in one transaction; a later transaction can never re-apply
 RETURN NEW;
END $t$;
CREATE TRIGGER payment_accounts_01_gate BEFORE INSERT OR UPDATE ON medicuria_hr.payment_accounts FOR EACH ROW EXECUTE FUNCTION medicuria_hr.gate_current_account();

GRANT SELECT,INSERT,UPDATE ON medicuria_hr.payment_account_changes TO medicuria_hr_runtime;
ALTER TABLE medicuria_hr.payment_account_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.payment_account_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY hr_scoped_access ON medicuria_hr.payment_account_changes FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
COMMIT;
