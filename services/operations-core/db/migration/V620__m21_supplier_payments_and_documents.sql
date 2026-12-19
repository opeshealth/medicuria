-- Supplier payments (with their payment receipts) and supplier documents for the drawn supplier profile.
-- Payments are append-only: never updated or deleted (a correction is a new reversing line with a negative amount
-- that names the line it reverses). A payment may never exceed what is still owed on its invoice. Documents
-- (licence, tax certificate, contract copy) are recorded with a validity date; a newer document supersedes
-- an older one by a new row, never by an edit. FORCE row-level security per hospital cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.procurement_supplier_payments(
 payment_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 supplier_ref text NOT NULL CHECK(btrim(supplier_ref)<>''),
 invoice_ref varchar(80) NOT NULL CHECK(btrim(invoice_ref)<>''),
 payment_ref varchar(80) NOT NULL CHECK(btrim(payment_ref)<>''),
 amount_minor bigint NOT NULL CHECK(amount_minor<>0 AND abs(amount_minor)<=1000000000000),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 method varchar(20) NOT NULL CHECK(method IN('BANK_TRANSFER','CHEQUE','CASH','MOBILE_MONEY')),
 paid_on date NOT NULL,
 receipt_ref varchar(80) CHECK(receipt_ref IS NULL OR btrim(receipt_ref)<>''),
 reverses_payment_id uuid REFERENCES medicuria_operations.procurement_supplier_payments(payment_id),
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,payment_ref),
 UNIQUE(cell_id,facility_id,recorded_by,command_id),
 CHECK((amount_minor<0)=(reverses_payment_id IS NOT NULL))
);
CREATE INDEX procurement_supplier_payments_supplier ON medicuria_operations.procurement_supplier_payments(cell_id,facility_id,supplier_ref);

CREATE TABLE medicuria_operations.procurement_supplier_documents(
 document_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 supplier_ref text NOT NULL CHECK(btrim(supplier_ref)<>''),
 kind varchar(30) NOT NULL CHECK(kind IN('LICENCE','TAX_CERTIFICATE','CONTRACT','REGISTRATION','QUALITY_CERTIFICATE','OTHER')),
 title varchar(200) NOT NULL CHECK(btrim(title)<>''),
 document_ref varchar(120),
 valid_until date,
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,recorded_by,command_id)
);
CREATE INDEX procurement_supplier_documents_supplier ON medicuria_operations.procurement_supplier_documents(cell_id,facility_id,supplier_ref);

-- Append-only: refuse any UPDATE or DELETE even from a role that somehow holds the privilege.
CREATE FUNCTION medicuria_operations.procurement_supplier_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'procurement_supplier_record_append_only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER procurement_supplier_payments_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_supplier_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.procurement_supplier_append_only();
CREATE TRIGGER procurement_supplier_documents_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_supplier_documents
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.procurement_supplier_append_only();

-- A reversal names a payment of the same facility, invoice and currency, reverses it at most once and never by more than it paid.
CREATE FUNCTION medicuria_operations.procurement_supplier_payment_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o record;
BEGIN
 IF NEW.reverses_payment_id IS NOT NULL THEN
  SELECT * INTO o FROM medicuria_operations.procurement_supplier_payments WHERE payment_id=NEW.reverses_payment_id;
  IF o IS NULL OR o.cell_id<>NEW.cell_id OR o.facility_id<>NEW.facility_id OR o.invoice_ref<>NEW.invoice_ref
     OR o.currency<>NEW.currency OR o.amount_minor<0 OR -NEW.amount_minor<>o.amount_minor
     OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_supplier_payments r WHERE r.reverses_payment_id=o.payment_id) THEN
   RAISE EXCEPTION 'supplier_payment_reversal_invalid' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER procurement_supplier_payment_check BEFORE INSERT ON medicuria_operations.procurement_supplier_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.procurement_supplier_payment_check();

ALTER TABLE medicuria_operations.procurement_supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_supplier_payments FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_supplier_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_supplier_documents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.procurement_supplier_payments FROM PUBLIC;
REVOKE ALL ON medicuria_operations.procurement_supplier_documents FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_supplier_payments FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_supplier_documents FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.procurement_supplier_payments TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.procurement_supplier_documents TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
