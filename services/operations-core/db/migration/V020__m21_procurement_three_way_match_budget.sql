-- MEDICURIA V020 (M21 only, additive): requisition lines, goods receipts (GRN), supplier invoice,
-- recorded three-way match and cost-centre budget commitments.
-- No external ERP/finance connectivity is created or claimed. Budgets are provisioned by the
-- hospital finance authority (independent role); the runtime role can only increase committed_minor.
BEGIN;
CREATE TABLE medicuria_operations.procurement_lines(
 line_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no BETWEEN 1 AND 200),
 description varchar(240) NOT NULL CHECK(description<>''),
 quantity bigint NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
 unit_price_minor bigint NOT NULL CHECK(unit_price_minor>=0),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id,line_no),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE TABLE medicuria_operations.procurement_receipts(
 receipt_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 receipt_ref varchar(160) NOT NULL CHECK(receipt_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 payload_digest char(64) NOT NULL CHECK(payload_digest ~ '^[0-9a-f]{64}$'),
 received_by uuid NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,receipt_ref),
 UNIQUE(cell_id,facility_id,receipt_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE INDEX procurement_receipts_item ON medicuria_operations.procurement_receipts(cell_id,facility_id,item_id,received_at);
CREATE TABLE medicuria_operations.procurement_receipt_lines(
 receipt_id uuid NOT NULL,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 line_no integer NOT NULL,
 quantity_received bigint NOT NULL CHECK(quantity_received>=0),
 quantity_accepted bigint NOT NULL CHECK(quantity_accepted>=0),
 condition_code varchar(12) NOT NULL CHECK(condition_code IN('GOOD','DAMAGED','SHORT','REJECTED')),
 PRIMARY KEY(receipt_id,line_no),
 CHECK(quantity_accepted<=quantity_received),
 CHECK(condition_code='GOOD' OR quantity_accepted<quantity_received OR condition_code='SHORT'),
 FOREIGN KEY(cell_id,facility_id,receipt_id) REFERENCES medicuria_operations.procurement_receipts(cell_id,facility_id,receipt_id),
 FOREIGN KEY(cell_id,facility_id,item_id,line_no) REFERENCES medicuria_operations.procurement_lines(cell_id,facility_id,item_id,line_no)
);
CREATE TABLE medicuria_operations.procurement_invoices(
 invoice_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 invoice_ref varchar(160) NOT NULL CHECK(invoice_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id),
 UNIQUE(cell_id,facility_id,invoice_ref),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE TABLE medicuria_operations.procurement_matches(
 match_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 ordered_minor bigint NOT NULL CHECK(ordered_minor>=0),
 accepted_minor bigint NOT NULL CHECK(accepted_minor>=0),
 invoice_minor bigint NOT NULL CHECK(invoice_minor>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 matched_by uuid NOT NULL,
 matched_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(accepted_minor<=ordered_minor),
 CHECK(invoice_minor=accepted_minor),
 UNIQUE(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE TABLE medicuria_operations.procurement_budgets(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 cost_centre varchar(160) NOT NULL CHECK(cost_centre<>''),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 limit_minor bigint NOT NULL CHECK(limit_minor>=0),
 committed_minor bigint NOT NULL DEFAULT 0 CHECK(committed_minor>=0),
 PRIMARY KEY(cell_id,facility_id,cost_centre,currency),
 CHECK(committed_minor<=limit_minor)
);
CREATE TABLE medicuria_operations.procurement_budget_commitments(
 commitment_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 cost_centre varchar(160) NOT NULL, currency char(3) NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 committed_by uuid NOT NULL,
 committed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,cost_centre,currency)
  REFERENCES medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency)
);
-- Lines are frozen once the purchase order exists.
CREATE FUNCTION medicuria_operations.m21_lines_frozen() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_orders p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.item_id=NEW.item_id) THEN
  RAISE EXCEPTION 'm21_lines_frozen' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_lines_frozen BEFORE INSERT ON medicuria_operations.procurement_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_lines_frozen();
-- The runtime role may only consume budget (monotonic), never release or re-limit it.
CREATE FUNCTION medicuria_operations.m21_budget_monotonic() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.committed_minor<OLD.committed_minor OR NEW.limit_minor<>OLD.limit_minor
    OR NEW.cost_centre<>OLD.cost_centre OR NEW.currency<>OLD.currency THEN
  RAISE EXCEPTION 'm21_budget_monotonic' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_budget_monotonic BEFORE UPDATE ON medicuria_operations.procurement_budgets
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_budget_monotonic();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['procurement_lines','procurement_receipts','procurement_receipt_lines',
   'procurement_invoices','procurement_matches','procurement_budgets','procurement_budget_commitments']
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
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_operations.procurement_lines TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.procurement_receipts TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.procurement_receipt_lines TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.procurement_invoices TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.procurement_matches TO medicuria_operations_runtime;
GRANT SELECT ON medicuria_operations.procurement_budgets TO medicuria_operations_runtime;
GRANT UPDATE(committed_minor) ON medicuria_operations.procurement_budgets TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.procurement_budget_commitments TO medicuria_operations_runtime;
COMMIT;
