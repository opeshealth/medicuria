-- MEDICURIA M19 V123: refunds/reversals with independent approval, invoice disputes and payer allocations (the interface M20 uses).
-- No approval threshold, payer, claim rule or provider is configured here.
BEGIN;
CREATE TABLE medicuria_operations.m19_refunds(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 refund_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 shift_id uuid,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 status varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','APPROVED','REJECTED','SETTLED')),
 requested_by uuid NOT NULL,requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,decided_at timestamptz,decision_note varchar(240),
 settled_by uuid,settled_at timestamptz,settlement_ref varchar(160),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,refund_id),
 FOREIGN KEY(cell_id,facility_id,payment_id) REFERENCES medicuria_operations.m19_payments(cell_id,facility_id,payment_id),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,shift_id) REFERENCES medicuria_operations.m19_shifts(cell_id,facility_id,shift_id),
 CONSTRAINT m19_refund_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT m19_refund_decided_shape CHECK((status='REQUESTED')=(decided_by IS NULL)),
 CONSTRAINT m19_refund_settled_shape CHECK((status='SETTLED')=(settled_at IS NOT NULL AND settled_by IS NOT NULL AND settlement_ref IS NOT NULL))
);
CREATE FUNCTION medicuria_operations.m19_refund_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','decided_by','decided_at','decision_note','settled_by','settled_at','settlement_ref','shift_id'];
 pay medicuria_operations.m19_payments%ROWTYPE;total bigint;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT * INTO pay FROM medicuria_operations.m19_payments WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND payment_id=NEW.payment_id;
  IF pay.status IS DISTINCT FROM 'CONFIRMED' OR pay.invoice_id<>NEW.invoice_id OR pay.currency<>NEW.currency THEN
   RAISE EXCEPTION 'm19_refund_needs_confirmed_payment' USING ERRCODE='integrity_constraint_violation'; END IF;
  SELECT COALESCE(sum(amount_minor),0) INTO total FROM medicuria_operations.m19_refunds
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND payment_id=NEW.payment_id AND status<>'REJECTED';
  IF total+NEW.amount_minor>pay.amount_minor THEN
   RAISE EXCEPTION 'm19_refund_exceeds_payment' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_refund_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_refund_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (OLD.status,NEW.status) IN(('REQUESTED','APPROVED'),('REQUESTED','REJECTED'),('APPROVED','SETTLED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_refund_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_refund_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_refunds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_refund_guard();
-- a SETTLED refund must carry its ledger journal in the same transaction
CREATE FUNCTION medicuria_operations.m19_refund_has_journal() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_journals j WHERE j.cell_id=NEW.cell_id AND j.facility_id=NEW.facility_id
   AND j.source_type='REFUND' AND j.source_id=NEW.refund_id AND j.kind='REFUND') THEN
  RAISE EXCEPTION 'm19_refund_settled_without_journal' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m19_refund_has_journal AFTER UPDATE OF status ON medicuria_operations.m19_refunds
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.status='SETTLED') EXECUTE FUNCTION medicuria_operations.m19_refund_has_journal();

CREATE TABLE medicuria_operations.m19_disputes(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 dispute_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 status varchar(10) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','UPHELD','REJECTED','WITHDRAWN')),
 raised_by uuid NOT NULL,raised_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 resolved_by uuid,resolved_at timestamptz,resolution_ref varchar(160),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,dispute_id),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 CONSTRAINT m19_dispute_resolved_shape CHECK((status='OPEN')=(resolved_at IS NULL)),
 CONSTRAINT m19_dispute_independent CHECK(status IN('OPEN','WITHDRAWN') OR (resolved_by IS NOT NULL AND resolved_by<>raised_by AND resolution_ref IS NOT NULL))
);
CREATE UNIQUE INDEX m19_one_open_dispute ON medicuria_operations.m19_disputes(cell_id,facility_id,invoice_id) WHERE status='OPEN';
CREATE FUNCTION medicuria_operations.m19_dispute_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','resolved_by','resolved_at','resolution_ref'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_dispute_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 OR OLD.status<>'OPEN' THEN
  RAISE EXCEPTION 'm19_dispute_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_dispute_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_disputes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_dispute_guard();

-- payer allocations: the share of an issued invoice that a payer (M20) is expected to settle
CREATE TABLE medicuria_operations.m19_payer_allocations(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 allocation_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 payer_ref varchar(120) NOT NULL CHECK(length(btrim(payer_ref))>0),
 claim_ref varchar(120),
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 business_key varchar(120) NOT NULL CHECK(length(btrim(business_key))>0),
 status varchar(10) NOT NULL DEFAULT 'ALLOCATED' CHECK(status IN('ALLOCATED','SETTLED','RELEASED')),
 allocated_by uuid NOT NULL,allocated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 closed_by uuid,closed_at timestamptz,settlement_ref varchar(160),release_reason varchar(240),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,allocation_id),
 UNIQUE(cell_id,facility_id,business_key),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 CONSTRAINT m19_alloc_closed_shape CHECK((status='ALLOCATED')=(closed_at IS NULL)),
 CONSTRAINT m19_alloc_settled_ref CHECK((status='SETTLED')=(settlement_ref IS NOT NULL)),
 CONSTRAINT m19_alloc_released_reason CHECK((status='RELEASED')=(release_reason IS NOT NULL))
);
CREATE FUNCTION medicuria_operations.m19_alloc_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','closed_by','closed_at','settlement_ref','release_reason'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_alloc_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 OR OLD.status<>'ALLOCATED' THEN
  RAISE EXCEPTION 'm19_alloc_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_alloc_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_payer_allocations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_alloc_guard();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_refunds','m19_disputes','m19_payer_allocations'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_refunds,medicuria_operations.m19_disputes,medicuria_operations.m19_payer_allocations TO medicuria_operations_runtime;
COMMIT;
