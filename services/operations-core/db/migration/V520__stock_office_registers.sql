-- MEDICURIA V520: stock office registers drawn in 7-stock-office.html with no service yet
-- (cold chain readings, ward par levels, kits, donations, loans/consignment, quality complaints,
-- store inspections, disposal workflow, recalls, period close). Additive only; the stock ledger
-- (stock_movements / stock_balances) is untouched except that recalled lots held through
-- stock_recall_holds join the held-quantity reconciliation that V144 already enforces, so recalled
-- stock cannot be picked or issued (available = on_hand - reserved - held everywhere).
BEGIN;

CREATE TABLE medicuria_operations.stock_temperature_readings(
 reading_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 unit_code varchar(160) NOT NULL CHECK(unit_code<>''),
 temperature_c numeric(6,1) NOT NULL CHECK(temperature_c BETWEEN -60 AND 60),
 freezer boolean NOT NULL DEFAULT false,
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,recorded_by,command_id)
);

CREATE TABLE medicuria_operations.stock_par_levels(
 par_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 unit_code varchar(160) NOT NULL CHECK(unit_code<>''),
 item_id uuid NOT NULL,
 par_quantity bigint NOT NULL CHECK(par_quantity>=0 AND par_quantity<=1000000000),
 cupboard_quantity bigint NOT NULL DEFAULT 0 CHECK(cupboard_quantity>=0 AND cupboard_quantity<=1000000000),
 topup_day varchar(32) NOT NULL DEFAULT '',
 active boolean NOT NULL DEFAULT true,
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,unit_code,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);

CREATE TABLE medicuria_operations.stock_kits(
 kit_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 name_en varchar(240) NOT NULL CHECK(btrim(name_en)<>''),
 name_fr varchar(240) NOT NULL CHECK(btrim(name_fr)<>''),
 active boolean NOT NULL DEFAULT true,
 created_by uuid NOT NULL,
 command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,created_by,command_id)
);
CREATE TABLE medicuria_operations.stock_kit_lines(
 kit_id uuid NOT NULL REFERENCES medicuria_operations.stock_kits(kit_id),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 quantity_per_kit bigint NOT NULL CHECK(quantity_per_kit>0 AND quantity_per_kit<=1000000),
 PRIMARY KEY(kit_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);

CREATE TABLE medicuria_operations.stock_donations(
 donation_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 donor varchar(160) NOT NULL CHECK(btrim(donor)<>''),
 programme varchar(160),
 item_id uuid,
 item_title varchar(240) NOT NULL CHECK(btrim(item_title)<>''),
 quantity bigint NOT NULL CHECK(quantity>0 AND quantity<=1000000000),
 unit varchar(40),
 value_minor bigint CHECK(value_minor IS NULL OR value_minor>=0),
 currency char(3) CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$'),
 restriction varchar(500),
 expiry_date date,
 status varchar(20) NOT NULL DEFAULT 'RECEIVED' CHECK(status IN('RECEIVED','APPROVED','REFUSED')),
 received_by uuid NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 command_id uuid NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,received_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CHECK((status='RECEIVED' AND decided_by IS NULL AND decided_at IS NULL)
    OR (status<>'RECEIVED' AND decided_by IS NOT NULL AND decided_at IS NOT NULL))
);

CREATE TABLE medicuria_operations.stock_loans(
 loan_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(20) NOT NULL CHECK(kind IN('LEND','BORROW','CONSIGNMENT')),
 counterparty varchar(160) NOT NULL CHECK(btrim(counterparty)<>''),
 item_id uuid,
 item_title varchar(240) NOT NULL CHECK(btrim(item_title)<>''),
 quantity bigint NOT NULL CHECK(quantity>0 AND quantity<=1000000000),
 unit varchar(40),
 due_date date,
 status varchar(20) NOT NULL DEFAULT 'PENDING_APPROVAL'
   CHECK(status IN('PENDING_APPROVAL','OPEN','RETURNED','CANCELLED')),
 requested_by uuid NOT NULL,
 approved_by uuid,
 returned_by uuid,
 returned_at timestamptz,
 command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,requested_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CHECK(status<>'OPEN' OR approved_by IS NOT NULL),
 CHECK(status<>'RETURNED' OR (returned_by IS NOT NULL AND returned_at IS NOT NULL))
);

CREATE TABLE medicuria_operations.stock_quality_complaints(
 complaint_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid,
 item_title varchar(240) NOT NULL CHECK(btrim(item_title)<>''),
 lot_code varchar(160),
 description varchar(1000) NOT NULL CHECK(length(btrim(description))>=5),
 status varchar(20) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','REPORTED','CLOSED')),
 reported_to varchar(160),
 outcome varchar(500),
 created_by uuid NOT NULL,
 closed_by uuid,
 closed_at timestamptz,
 command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,created_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CHECK(status<>'CLOSED' OR (closed_by IS NOT NULL AND closed_at IS NOT NULL AND closed_by<>created_by))
);

CREATE TABLE medicuria_operations.stock_store_inspections(
 inspection_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 store_code varchar(160) NOT NULL CHECK(btrim(store_code)<>''),
 kind varchar(32) NOT NULL CHECK(kind IN('HOUSEKEEPING','PEST_CONTROL','TEMPERATURE_MAPPING','GENERAL')),
 result varchar(20) NOT NULL CHECK(result IN('PASS','ACTION_NEEDED')),
 note varchar(500),
 inspected_by uuid NOT NULL,
 command_id uuid NOT NULL,
 inspected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,inspected_by,command_id)
);

CREATE TABLE medicuria_operations.stock_disposals(
 disposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 bin_code varchar(160) NOT NULL,
 quantity bigint NOT NULL CHECK(quantity>0 AND quantity<=1000000000),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 method varchar(32) NOT NULL CHECK(method IN('RETURN_TO_SUPPLIER','INCINERATION','ENCAPSULATION','OTHER')),
 status varchar(20) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','APPROVED','COMPLETED','REJECTED')),
 requested_by uuid NOT NULL,
 approved_by uuid,
 completed_by uuid,
 certificate_ref varchar(160),
 command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,requested_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id,lot_code,bin_code)
   REFERENCES medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code),
 CHECK(status='REQUESTED' OR approved_by IS NOT NULL),
 CHECK(approved_by IS NULL OR approved_by<>requested_by),
 CHECK(status<>'COMPLETED' OR (completed_by IS NOT NULL AND certificate_ref IS NOT NULL
        AND completed_by<>approved_by))
);

CREATE TABLE medicuria_operations.stock_recalls(
 recall_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 status varchar(20) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','CLOSED')),
 held_quantity bigint NOT NULL DEFAULT 0 CHECK(held_quantity>=0),
 started_by uuid NOT NULL,
 closed_by uuid,
 closed_at timestamptz,
 command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,started_by,command_id)
);
CREATE TABLE medicuria_operations.stock_recall_holds(
 recall_id uuid NOT NULL REFERENCES medicuria_operations.stock_recalls(recall_id),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 bin_code varchar(160) NOT NULL,
 quantity bigint NOT NULL CHECK(quantity>0),
 PRIMARY KEY(recall_id,item_id,lot_code,bin_code),
 FOREIGN KEY(cell_id,facility_id,item_id,lot_code,bin_code)
   REFERENCES medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code)
);

CREATE TABLE medicuria_operations.stock_periods(
 period_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 period_month date NOT NULL CHECK(period_month=DATE_TRUNC('month',period_month)::date),
 state varchar(20) NOT NULL DEFAULT 'OPEN' CHECK(state IN('OPEN','CLOSED')),
 closed_by uuid,
 closed_at timestamptz,
 signed_by uuid,
 signed_at timestamptz,
 UNIQUE(cell_id,facility_id,period_month),
 CHECK((state='OPEN' AND closed_by IS NULL) OR (state='CLOSED' AND closed_by IS NOT NULL)),
 CHECK(signed_by IS NULL OR signed_by<>closed_by)
);

-- Recalled lots join the V144 held reconciliation: held = open return holds + open recall holds.
CREATE OR REPLACE FUNCTION medicuria_operations.m22_check_return_held() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE k record; expected bigint; actual bigint;
BEGIN
 IF TG_OP='DELETE' THEN k:=OLD; ELSE k:=NEW; END IF;
 IF TG_TABLE_NAME='stock_movements' THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_return_holds WHERE movement_id=k.movement_id)
  THEN RAISE EXCEPTION 'm22_return_must_be_quarantined' USING ERRCODE='23514'; END IF;
 END IF;
 SELECT b.held INTO actual FROM medicuria_operations.stock_balances b
   WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)
       =(k.cell_id,k.facility_id,k.item_id,k.lot_code,k.bin_code);
 IF actual IS NULL THEN RETURN NULL; END IF;
 SELECT COALESCE(sum(h.quantity),0)::bigint INTO expected FROM (
   SELECT quantity FROM medicuria_operations.stock_return_holds h
    WHERE (h.cell_id,h.facility_id,h.item_id,h.lot_code,h.bin_code)
        =(k.cell_id,k.facility_id,k.item_id,k.lot_code,k.bin_code) AND h.state='HELD'
   UNION ALL
   SELECT rh.quantity FROM medicuria_operations.stock_recall_holds rh
    JOIN medicuria_operations.stock_recalls r ON r.recall_id=rh.recall_id
   WHERE (rh.cell_id,rh.facility_id,rh.item_id,rh.lot_code,rh.bin_code)
        =(k.cell_id,k.facility_id,k.item_id,k.lot_code,k.bin_code) AND r.status='OPEN'
 ) h;
 IF actual IS DISTINCT FROM expected
 THEN RAISE EXCEPTION 'm22_held_quantity_mismatch' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER m22_recall_hold_reconciles AFTER INSERT OR UPDATE OR DELETE ON medicuria_operations.stock_recall_holds
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_check_return_held();
CREATE CONSTRAINT TRIGGER m22_recall_status_reconciles AFTER UPDATE OF status ON medicuria_operations.stock_recalls
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_check_return_held();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stock_temperature_readings','stock_par_levels','stock_kits','stock_kit_lines',
   'stock_donations','stock_loans','stock_quality_complaints','stock_store_inspections','stock_disposals',
   'stock_recalls','stock_recall_holds','stock_periods']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_operations.stock_temperature_readings TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_par_levels TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_kits TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_kit_lines TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_donations TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_loans TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_quality_complaints TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_store_inspections TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_disposals TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE(status,closed_by,closed_at,held_quantity) ON medicuria_operations.stock_recalls TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_recall_holds TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_periods TO medicuria_operations_runtime;
COMMIT;
