-- MEDICURIA M19 V121: billing accounts, charge capture (calculated -> posted -> invoiced, reversed) and invoices
-- (draft -> issued -> settled / cancelled). Amounts are bigint minor units; no price, rate or code is seeded.
BEGIN;

CREATE TABLE medicuria_operations.m19_accounts(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 account_id uuid NOT NULL,
 patient_ref uuid NOT NULL,           -- opaque reference supplied by the verified caller; M19 does not own patient identity
 encounter_ref uuid,
 currency char(3) NOT NULL,
 status varchar(8) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','CLOSED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 closed_by uuid,closed_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code),
 CONSTRAINT m19_account_closed_shape CHECK((status='CLOSED')=(closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX m19_account_one_open ON medicuria_operations.m19_accounts
 (cell_id,facility_id,patient_ref,COALESCE(encounter_ref,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE status='OPEN';

CREATE TABLE medicuria_operations.m19_invoices(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 account_id uuid NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ISSUED','SETTLED','CANCELLED')),
 invoice_number bigint,
 currency char(3) NOT NULL,
 subtotal_minor bigint NOT NULL DEFAULT 0 CHECK(subtotal_minor>=0),
 tax_minor bigint NOT NULL DEFAULT 0 CHECK(tax_minor>=0),
 total_minor bigint NOT NULL DEFAULT 0 CHECK(total_minor=subtotal_minor+tax_minor),
 paid_minor bigint NOT NULL DEFAULT 0 CHECK(paid_minor>=0),
 payer_allocated_minor bigint NOT NULL DEFAULT 0 CHECK(payer_allocated_minor>=0),   -- ALLOCATED + SETTLED payer shares (M20)
 payer_settled_minor bigint NOT NULL DEFAULT 0 CHECK(payer_settled_minor>=0),
 dispute_open boolean NOT NULL DEFAULT false,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 drafted_by uuid NOT NULL,drafted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 issued_by uuid,issued_at timestamptz,
 settled_at timestamptz,
 cancelled_by uuid,cancelled_at timestamptz,cancel_reason varchar(240),
 PRIMARY KEY(cell_id,facility_id,invoice_id),
 UNIQUE(cell_id,facility_id,invoice_number),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code),
 CONSTRAINT m19_inv_issue_shape CHECK((status IN('ISSUED','SETTLED'))=(invoice_number IS NOT NULL AND issued_by IS NOT NULL AND issued_at IS NOT NULL)
   OR status IN('CANCELLED')),
 CONSTRAINT m19_inv_independent_issue CHECK(issued_by IS NULL OR issued_by<>drafted_by),
 CONSTRAINT m19_inv_cancel_shape CHECK((status='CANCELLED')=(cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL)),
 CONSTRAINT m19_inv_payer_bounds CHECK(payer_settled_minor<=payer_allocated_minor AND paid_minor+payer_allocated_minor<=total_minor),
 CONSTRAINT m19_inv_settled_shape CHECK((status='SETTLED')=(settled_at IS NOT NULL) OR status='CANCELLED'),
 CONSTRAINT m19_inv_settled_balance CHECK(status<>'SETTLED' OR paid_minor+payer_settled_minor=total_minor)
);
CREATE UNIQUE INDEX m19_invoice_one_draft ON medicuria_operations.m19_invoices(cell_id,facility_id,account_id) WHERE status='DRAFT';

CREATE TABLE medicuria_operations.m19_charges(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 charge_id uuid NOT NULL,
 account_id uuid NOT NULL,
 charge_code varchar(40) NOT NULL,
 description varchar(240) NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100000),
 currency char(3) NOT NULL,
 price_id uuid NOT NULL,               -- the approved tariff entry the price was read from
 unit_price_minor bigint NOT NULL CHECK(unit_price_minor>=0),
 discount_minor bigint NOT NULL DEFAULT 0 CHECK(discount_minor>=0),
 discount_basis_ref varchar(160),
 discount_approved_by uuid,
 tax_code varchar(40),
 tax_rate_bp integer CHECK(tax_rate_bp IS NULL OR tax_rate_bp BETWEEN 0 AND 100000),
 net_minor bigint NOT NULL CHECK(net_minor>=0),
 tax_minor bigint NOT NULL CHECK(tax_minor>=0),
 source_kind varchar(40) NOT NULL CHECK(source_kind ~ '^[A-Za-z0-9_.:-]{1,40}$'),
 source_ref varchar(120) NOT NULL CHECK(length(btrim(source_ref))>0),
 status varchar(10) NOT NULL DEFAULT 'CALCULATED' CHECK(status IN('CALCULATED','POSTED','INVOICED','REVERSED')),
 invoice_id uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 posted_by uuid,posted_at timestamptz,
 reversed_by uuid,reversed_at timestamptz,reverse_reason varchar(240),
 PRIMARY KEY(cell_id,facility_id,charge_id),
 UNIQUE(cell_id,facility_id,account_id,source_kind,source_ref,charge_code),   -- stable business id: one charge per source order line
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,charge_code) REFERENCES medicuria_operations.m19_charge_codes(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,price_id) REFERENCES medicuria_operations.m19_tariff_prices(cell_id,facility_id,price_id),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 CONSTRAINT m19_charge_net CHECK(net_minor=quantity::bigint*unit_price_minor-discount_minor),
 CONSTRAINT m19_charge_tax CHECK(tax_minor=(net_minor*COALESCE(tax_rate_bp,0)+5000)/10000),
 CONSTRAINT m19_charge_discount CHECK(discount_minor=0 OR (discount_basis_ref IS NOT NULL AND length(btrim(discount_basis_ref))>0
   AND discount_approved_by IS NOT NULL AND discount_approved_by<>created_by)),
 CONSTRAINT m19_charge_posted_shape CHECK((status IN('POSTED','INVOICED','REVERSED'))=(posted_at IS NOT NULL AND posted_by IS NOT NULL)),
 CONSTRAINT m19_charge_invoice_shape CHECK((status='INVOICED')=(invoice_id IS NOT NULL)),
 CONSTRAINT m19_charge_reversed_shape CHECK((status='REVERSED')=(reversed_at IS NOT NULL AND reverse_reason IS NOT NULL))
);
CREATE INDEX m19_charge_account ON medicuria_operations.m19_charges(cell_id,facility_id,account_id,status);

CREATE TABLE medicuria_operations.m19_invoice_lines(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 invoice_id uuid NOT NULL,line_no smallint NOT NULL CHECK(line_no>=1),
 charge_id uuid NOT NULL,
 description varchar(240) NOT NULL,
 quantity integer NOT NULL,unit_price_minor bigint NOT NULL,discount_minor bigint NOT NULL,
 tax_code varchar(40),tax_rate_bp integer,
 net_minor bigint NOT NULL,tax_minor bigint NOT NULL,
 PRIMARY KEY(cell_id,facility_id,invoice_id,line_no),
 UNIQUE(cell_id,facility_id,invoice_id,charge_id),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,charge_id) REFERENCES medicuria_operations.m19_charges(cell_id,facility_id,charge_id)
);

-- Charge guard: only the documented transitions; commercial columns are frozen after creation.
CREATE FUNCTION medicuria_operations.m19_charge_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','invoice_id','posted_by','posted_at','reversed_by','reversed_at','reverse_reason'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_charge_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='CALCULATED' AND NEW.status='CALCULATED' THEN
  -- the independent discount approver may adjust ONLY the discount and the amounts derived from it
  IF (to_jsonb(NEW)-strip-ARRAY['discount_minor','discount_basis_ref','discount_approved_by','net_minor','tax_minor'])
     IS DISTINCT FROM (to_jsonb(OLD)-strip-ARRAY['discount_minor','discount_basis_ref','discount_approved_by','net_minor','tax_minor']) THEN
   RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (OLD.status,NEW.status) IN(('CALCULATED','POSTED'),('POSTED','INVOICED'),('INVOICED','POSTED'),('POSTED','REVERSED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_charge_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_charge_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_charges
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_charge_guard();
-- A POSTED charge must have its ledger journal (CHARGE_POST) in the same transaction as the posting transition.
CREATE FUNCTION medicuria_operations.m19_charge_posted_has_journal() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_journals j WHERE j.cell_id=NEW.cell_id AND j.facility_id=NEW.facility_id
   AND j.source_type='CHARGE' AND j.source_id=NEW.charge_id AND j.kind='CHARGE_POST') THEN
  RAISE EXCEPTION 'm19_charge_posted_without_journal' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m19_charge_posted_has_journal AFTER UPDATE OF status ON medicuria_operations.m19_charges
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.status='POSTED' AND OLD.status='CALCULATED')
 EXECUTE FUNCTION medicuria_operations.m19_charge_posted_has_journal();

-- Invoice guard: lifecycle DRAFT -> ISSUED -> SETTLED (and SETTLED -> ISSUED only when a refund reopens the balance), ISSUED/DRAFT -> CANCELLED.
CREATE FUNCTION medicuria_operations.m19_invoice_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_invoice_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_invoice_version' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id OR NEW.account_id<>OLD.account_id
    OR NEW.currency<>OLD.currency OR NEW.drafted_by<>OLD.drafted_by THEN
  RAISE EXCEPTION 'm19_invoice_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status<>'DRAFT' AND (NEW.subtotal_minor<>OLD.subtotal_minor OR NEW.tax_minor<>OLD.tax_minor OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number) THEN
  RAISE EXCEPTION 'm19_invoice_totals_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status=NEW.status AND OLD.status IN('DRAFT','ISSUED','SETTLED') THEN RETURN NEW; END IF;
 IF (OLD.status,NEW.status) IN(('DRAFT','ISSUED'),('ISSUED','SETTLED'),('SETTLED','ISSUED'),('DRAFT','CANCELLED'),('ISSUED','CANCELLED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_invoice_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_invoice_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_invoices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_invoice_guard();
CREATE TRIGGER m19_invoice_lines_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_invoice_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_invoice_lines_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_invoice_lines
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_accounts','m19_invoices','m19_charges','m19_invoice_lines'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_accounts,medicuria_operations.m19_invoices,medicuria_operations.m19_charges TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m19_invoice_lines TO medicuria_operations_runtime;
COMMIT;
