-- MEDICURIA V021 (M21 only, additive): supplier quotations (RFQ evidence), conflict-of-interest
-- declarations, returns to supplier, and supplier qualification documents with expiry.
-- All four tables are append-only for the restricted runtime role (SELECT,INSERT only).
-- No external ERP/finance/regulator connectivity is created or claimed.
BEGIN;
CREATE TABLE medicuria_operations.procurement_quotations(
 quote_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 supplier_ref uuid NOT NULL,
 quote_ref varchar(160) NOT NULL CHECK(quote_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 valid_until date NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id,supplier_ref),
 UNIQUE(cell_id,facility_id,quote_ref),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,supplier_ref) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE TABLE medicuria_operations.procurement_conflict_declarations(
 declaration_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 declarant uuid NOT NULL,
 conflict boolean NOT NULL,
 note varchar(500) NOT NULL DEFAULT '' CHECK(conflict=false OR note<>''),
 declared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id,declarant),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE TABLE medicuria_operations.procurement_returns(
 return_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 return_ref varchar(160) NOT NULL CHECK(return_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 payload_digest char(64) NOT NULL CHECK(payload_digest ~ '^[0-9a-f]{64}$'),
 line_no integer NOT NULL,
 quantity bigint NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
 reason_code varchar(16) NOT NULL CHECK(reason_code IN('DAMAGED','WRONG_ITEM','EXCESS','QUALITY','OTHER')),
 returned_by uuid NOT NULL,
 returned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,return_ref),
 FOREIGN KEY(cell_id,facility_id,item_id,line_no) REFERENCES medicuria_operations.procurement_lines(cell_id,facility_id,item_id,line_no)
);
CREATE TABLE medicuria_operations.procurement_supplier_documents(
 doc_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, supplier_id uuid NOT NULL,
 doc_kind varchar(24) NOT NULL CHECK(doc_kind IN('REGISTRATION','TAX','QUALIFICATION','INSURANCE','CONTACT','OTHER')),
 doc_ref varchar(160) NOT NULL CHECK(doc_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 valid_until date NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,supplier_id,doc_ref),
 FOREIGN KEY(cell_id,facility_id,supplier_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
-- Quotations are collected before the purchase order exists.
CREATE FUNCTION medicuria_operations.m21_quotes_before_order() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_orders p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.item_id=NEW.item_id) THEN
  RAISE EXCEPTION 'm21_quotes_frozen' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_quotes_before_order BEFORE INSERT ON medicuria_operations.procurement_quotations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_quotes_before_order();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['procurement_quotations','procurement_conflict_declarations',
   'procurement_returns','procurement_supplier_documents']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_m21 ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND ' ||
   'facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND ' ||
   'facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $rls$;
COMMIT;
