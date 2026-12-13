-- M19 V511: what a patient's advance deposit becomes (fault 2 of the 13 December billing review). Until now a deposit (V500) was only received:
-- nothing ever applied it to a bill or gave it back, so the money stayed in PATIENT_DEPOSITS (SYSCOHADA 4191) for good.
--  * Applying: part or all of what is still held settles an ISSUED invoice of the same folio. Dr PATIENT_DEPOSITS, Cr PATIENT_RECEIVABLE (4111).
--    The invoice's paid amount grows like a payment and payment clearance counts it. Each application is one append-only row with its journal.
--  * Refunding what is left: requested by the cashier, decided by a different person (m19:refund_approve, the same rule as payment refunds,
--    enforced again here by a CHECK), paid out by the cashier: Dr PATIENT_DEPOSITS, Cr the tender's account. Cash comes out of the cashier's
--    own open drawer. A rejected request returns nothing.
--  * A deposit row still never changes its amount, tender or folio; applied_minor and refunded_minor only grow, and never exceed the amount.
BEGIN;

ALTER TABLE medicuria_operations.m19_folio_deposits ADD COLUMN refunded_minor bigint NOT NULL DEFAULT 0 CHECK(refunded_minor>=0);
ALTER TABLE medicuria_operations.m19_folio_deposits ADD CONSTRAINT m19_deposit_within_amount CHECK(applied_minor+refunded_minor<=amount_minor);

CREATE OR REPLACE FUNCTION medicuria_operations.m19_deposit_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-'applied_minor'-'refunded_minor')<>(to_jsonb(OLD)-'applied_minor'-'refunded_minor')
    OR NEW.applied_minor<OLD.applied_minor OR NEW.refunded_minor<OLD.refunded_minor THEN
  RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;

DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 -- The kinds already allowed, read from either form the constraint has had: IN('A','B') (V120-V506) or = ANY('{A,B}'::text[]) (V507),
 -- plus every kind the code posts, so nothing allowed before is ever lost.
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),','))
  UNION SELECT unnest(ARRAY['CHARGE_POST','CHARGE_REVERSAL','PAYMENT','REFUND','PAYER_ALLOCATION','PAYER_ALLOCATION_RELEASE','PAYER_SETTLEMENT',
   'DEPOSIT','EXPENSE_PAYMENT','MANUAL_JOURNAL','DEPOSIT_APPLICATION','DEPOSIT_REFUND'])) s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals) AND 'DEPOSIT_REFUND'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_deposit_applications(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 application_id uuid NOT NULL,
 deposit_id uuid NOT NULL,
 account_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 journal_id uuid NOT NULL,
 applied_by uuid NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,application_id),
 FOREIGN KEY(cell_id,facility_id,deposit_id) REFERENCES medicuria_operations.m19_folio_deposits(cell_id,facility_id,deposit_id),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id)
);
CREATE INDEX m19_deposit_applications_deposit ON medicuria_operations.m19_deposit_applications(cell_id,facility_id,deposit_id);
CREATE INDEX m19_deposit_applications_account ON medicuria_operations.m19_deposit_applications(cell_id,facility_id,account_id);
CREATE INDEX m19_deposit_applications_invoice ON medicuria_operations.m19_deposit_applications(cell_id,facility_id,invoice_id);
CREATE INDEX m19_deposit_applications_journal ON medicuria_operations.m19_deposit_applications(cell_id,facility_id,journal_id);
CREATE FUNCTION medicuria_operations.m19_deposit_application_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_deposit_application_append_only' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_deposit_application_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_deposit_applications
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_deposit_application_guard();

CREATE TABLE medicuria_operations.m19_deposit_refunds(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 refund_id uuid NOT NULL,
 deposit_id uuid NOT NULL,
 account_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 status varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','APPROVED','REJECTED','SETTLED')),
 requested_by uuid NOT NULL,requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,decided_at timestamptz,decision_note varchar(240),
 settled_by uuid,settled_at timestamptz,settlement_ref varchar(160),shift_id uuid,journal_id uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,refund_id),
 FOREIGN KEY(cell_id,facility_id,deposit_id) REFERENCES medicuria_operations.m19_folio_deposits(cell_id,facility_id,deposit_id),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,shift_id) REFERENCES medicuria_operations.m19_shifts(cell_id,facility_id,shift_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id),
 -- nobody approves money out for themselves (not a setting)
 CONSTRAINT m19_deposit_refund_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT m19_deposit_refund_decided_shape CHECK((status='REQUESTED')=(decided_by IS NULL)),
 CONSTRAINT m19_deposit_refund_settled_shape CHECK((status='SETTLED')=(settled_at IS NOT NULL AND settled_by IS NOT NULL AND settlement_ref IS NOT NULL AND journal_id IS NOT NULL))
);
CREATE INDEX m19_deposit_refunds_deposit ON medicuria_operations.m19_deposit_refunds(cell_id,facility_id,deposit_id);
CREATE INDEX m19_deposit_refunds_account ON medicuria_operations.m19_deposit_refunds(cell_id,facility_id,account_id);
CREATE INDEX m19_deposit_refunds_shift ON medicuria_operations.m19_deposit_refunds(cell_id,facility_id,shift_id);
CREATE INDEX m19_deposit_refunds_journal ON medicuria_operations.m19_deposit_refunds(cell_id,facility_id,journal_id);
-- At most one open request per deposit, so two cashiers cannot promise the same money twice.
CREATE UNIQUE INDEX m19_deposit_refund_one_open ON medicuria_operations.m19_deposit_refunds(cell_id,facility_id,deposit_id) WHERE status IN('REQUESTED','APPROVED');
CREATE FUNCTION medicuria_operations.m19_deposit_refund_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','decided_by','decided_at','decision_note','settled_by','settled_at','settlement_ref','shift_id','journal_id'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_deposit_refund_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_deposit_refund_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (OLD.status,NEW.status) IN(('REQUESTED','APPROVED'),('REQUESTED','REJECTED'),('APPROVED','SETTLED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_deposit_refund_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_deposit_refund_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_deposit_refunds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_deposit_refund_guard();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_deposit_applications','m19_deposit_refunds'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
 GRANT SELECT,INSERT ON medicuria_operations.m19_deposit_applications TO medicuria_operations_runtime;
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_deposit_refunds TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
