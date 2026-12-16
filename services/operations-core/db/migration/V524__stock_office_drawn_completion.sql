-- MEDICURIA V524: drawn stock-office completion (7-stock-office.html audit gaps), additive only.
-- Item master profile (FR name, pack conversion, handling flags, VEN/ABC, default location, lead
-- time/safety stock), lot unit cost and weighted-average cost, GRN receipt checks with stock
-- creation quarantined until inspected (intake holds join the V144/V520 held reconciliation),
-- two-step transfers (in transit), count freeze, signed counts, excursion recalls, custody
-- cost centre / cool-box fields, and supplier-return credit-note tracking. No existing row or
-- behaviour is removed; every new column is nullable or defaulted so pre-V524 writers keep working.
BEGIN;

-- ---------------------------------------------------------------- item profile and valuation
CREATE TABLE medicuria_operations.stock_item_profiles(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 title_fr varchar(240),
 purchase_unit varchar(40), issue_unit varchar(40),
 pack_factor numeric(12,4) CHECK(pack_factor IS NULL OR pack_factor>0),
 lot_tracked boolean NOT NULL DEFAULT true,
 expiry_tracked boolean NOT NULL DEFAULT true,
 sterile boolean NOT NULL DEFAULT false,
 hazardous boolean NOT NULL DEFAULT false,
 asset_flag boolean NOT NULL DEFAULT false,
 freeze_sensitive boolean NOT NULL DEFAULT false,
 ven_class varchar(1) CHECK(ven_class IS NULL OR ven_class IN('V','E','N')),
 abc_class varchar(1) CHECK(abc_class IS NULL OR abc_class IN('A','B','C')),
 barcode varchar(160),
 storage_condition varchar(160),
 default_store varchar(160), default_zone varchar(160), default_rack varchar(160),
 default_shelf varchar(160), default_bin varchar(160),
 preferred_supplier_ref varchar(160),
 lead_time_days bigint CHECK(lead_time_days IS NULL OR (lead_time_days>=0 AND lead_time_days<=3650)),
 safety_stock bigint CHECK(safety_stock IS NULL OR safety_stock>=0),
 minimum_level bigint CHECK(minimum_level IS NULL OR minimum_level>=0),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);

CREATE TABLE medicuria_operations.stock_item_costs(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 weighted_avg_minor numeric(20,4) NOT NULL CHECK(weighted_avg_minor>=0),
 currency char(3) CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);

ALTER TABLE medicuria_operations.stock_lots
 ADD COLUMN unit_cost_minor bigint CHECK(unit_cost_minor IS NULL OR unit_cost_minor>=0),
 ADD COLUMN currency char(3) CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$');
ALTER TABLE medicuria_operations.stock_movements
 ADD COLUMN unit_cost_minor bigint CHECK(unit_cost_minor IS NULL OR unit_cost_minor>=0),
 ADD COLUMN cost_centre varchar(160);

-- ---------------------------------------------------------------- receiving: checks and intake quarantine
ALTER TABLE medicuria_operations.procurement_receipt_lines
 ADD CONSTRAINT procurement_receipt_lines_scope_uq UNIQUE(cell_id,facility_id,receipt_id,line_no);

CREATE TABLE medicuria_operations.stock_intake_holds(
 hold_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 receipt_id uuid NOT NULL, line_no integer NOT NULL,
 stock_item_id uuid NOT NULL, lot_code varchar(160) NOT NULL, bin_code varchar(160) NOT NULL,
 quantity bigint NOT NULL CHECK(quantity>0 AND quantity<=1000000000),
 state varchar(16) NOT NULL DEFAULT 'HELD' CHECK(state IN('HELD','RELEASED','REJECTED')),
 received_by uuid NOT NULL,
 released_by uuid, released_at timestamptz, decision_note varchar(500), release_command_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,receipt_id,line_no),
 FOREIGN KEY(cell_id,facility_id,receipt_id,line_no)
   REFERENCES medicuria_operations.procurement_receipt_lines(cell_id,facility_id,receipt_id,line_no),
 FOREIGN KEY(cell_id,facility_id,stock_item_id,lot_code,bin_code)
   REFERENCES medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code),
 CHECK((state='HELD' AND released_by IS NULL AND released_at IS NULL AND release_command_id IS NULL)
    OR (state<>'HELD' AND released_by IS NOT NULL AND released_at IS NOT NULL AND release_command_id IS NOT NULL
        AND released_by<>received_by))
);

ALTER TABLE medicuria_operations.procurement_lines
 ADD COLUMN stock_item_id uuid,
 ADD COLUMN unit varchar(40),
 ADD CONSTRAINT procurement_lines_stock_item_fk FOREIGN KEY(cell_id,facility_id,stock_item_id)
   REFERENCES medicuria_operations.items(cell_id,facility_id,id);

ALTER TABLE medicuria_operations.procurement_receipt_lines
 ADD COLUMN stock_item_id uuid,
 ADD COLUMN lot_code varchar(160),
 ADD COLUMN bin_code varchar(160),
 ADD COLUMN expiry_date date,
 ADD COLUMN check_packaging boolean,
 ADD COLUMN check_label boolean,
 ADD COLUMN check_lot boolean,
 ADD COLUMN check_expiry boolean,
 ADD COLUMN check_temperature boolean,
 ADD COLUMN check_coa boolean,
 ADD COLUMN short_dated_reason varchar(500),
 ADD COLUMN short_dated_approved_by uuid,
 ADD COLUMN quarantined boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT procurement_receipt_lines_stock_item_fk FOREIGN KEY(cell_id,facility_id,stock_item_id)
   REFERENCES medicuria_operations.items(cell_id,facility_id,id);

-- Held = open return holds + open recall holds + intake holds awaiting inspection (extends V520).
CREATE OR REPLACE FUNCTION medicuria_operations.m22_check_return_held() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE k record; expected bigint; actual bigint;
BEGIN
 IF TG_OP='DELETE' THEN k:=OLD; ELSE k:=NEW; END IF;
 IF TG_TABLE_NAME='stock_movements' THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_return_holds WHERE movement_id=k.movement_id)
  THEN RAISE EXCEPTION 'm22_return_must_be_quarantined' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_TABLE_NAME='stock_intake_holds' THEN
  SELECT b.held INTO actual FROM medicuria_operations.stock_balances b
    WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)
        =(k.cell_id,k.facility_id,k.stock_item_id,k.lot_code,k.bin_code);
 ELSE
  SELECT b.held INTO actual FROM medicuria_operations.stock_balances b
    WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)
        =(k.cell_id,k.facility_id,k.item_id,k.lot_code,k.bin_code);
 END IF;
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
   UNION ALL
   SELECT ih.quantity FROM medicuria_operations.stock_intake_holds ih
   WHERE (ih.cell_id,ih.facility_id,ih.stock_item_id,ih.lot_code,ih.bin_code)
        =(k.cell_id,k.facility_id,k.item_id,k.lot_code,k.bin_code) AND ih.state='HELD'
 ) h;
 IF actual IS DISTINCT FROM expected
 THEN RAISE EXCEPTION 'm22_held_quantity_mismatch' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER m22_intake_hold_reconciles AFTER INSERT OR UPDATE OR DELETE ON medicuria_operations.stock_intake_holds
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_check_return_held();

-- ---------------------------------------------------------------- transfers, custody, recalls, counts, returns
ALTER TABLE medicuria_operations.stock_transfers
 ADD COLUMN state varchar(16) NOT NULL DEFAULT 'RECEIVED' CHECK(state IN('IN_TRANSIT','RECEIVED')),
 ADD COLUMN dispatched_by uuid,
 ADD COLUMN dispatched_at timestamptz,
 ADD COLUMN received_by uuid,
 ADD COLUMN received_at timestamptz,
 ADD CONSTRAINT stock_transfers_receive_consistency
   CHECK((state='IN_TRANSIT' AND received_by IS NULL AND received_at IS NULL)
      OR (state='RECEIVED' AND (dispatched_by IS NULL OR received_by IS NOT NULL)));
GRANT UPDATE(state,received_by,received_at) ON medicuria_operations.stock_transfers TO medicuria_operations_runtime;

ALTER TABLE medicuria_operations.stock_custody_records
 ADD COLUMN cost_centre varchar(160),
 ADD COLUMN cool_box_ref varchar(160),
 ADD COLUMN minutes_out integer CHECK(minutes_out IS NULL OR minutes_out>=0);

ALTER TABLE medicuria_operations.stock_recalls
 ADD COLUMN kind varchar(16) NOT NULL DEFAULT 'RECALL' CHECK(kind IN('RECALL','EXCURSION')),
 ADD COLUMN pharmacist_decision varchar(500),
 ADD COLUMN pharmacist_decided_by uuid,
 ADD COLUMN pharmacist_decided_at timestamptz,
 ADD CONSTRAINT stock_recalls_excursion_decision
   CHECK((pharmacist_decided_by IS NULL AND pharmacist_decided_at IS NULL AND pharmacist_decision IS NULL)
      OR (pharmacist_decided_by IS NOT NULL AND pharmacist_decided_at IS NOT NULL AND pharmacist_decision IS NOT NULL));
GRANT UPDATE(pharmacist_decision,pharmacist_decided_by,pharmacist_decided_at)
 ON medicuria_operations.stock_recalls TO medicuria_operations_runtime;

ALTER TABLE medicuria_operations.stock_lots ADD COLUMN use_first boolean NOT NULL DEFAULT false;
GRANT UPDATE(use_first) ON medicuria_operations.stock_lots TO medicuria_operations_runtime;

CREATE TABLE medicuria_operations.stock_count_freezes(
 freeze_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 started_by uuid NOT NULL,
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ended_by uuid, ended_at timestamptz,
 command_id uuid NOT NULL,
 UNIQUE(cell_id,facility_id,started_by,command_id),
 CHECK((ended_by IS NULL AND ended_at IS NULL)
    OR (ended_by IS NOT NULL AND ended_at IS NOT NULL AND ended_by<>started_by))
);
CREATE UNIQUE INDEX stock_count_freezes_one_active ON medicuria_operations.stock_count_freezes
 (cell_id,facility_id) WHERE ended_at IS NULL;

ALTER TABLE medicuria_operations.stock_counts
 ADD COLUMN signed_by uuid,
 ADD COLUMN signed_at timestamptz,
 ADD CONSTRAINT stock_counts_sign_consistency
   CHECK((signed_by IS NULL AND signed_at IS NULL)
      OR (signed_by IS NOT NULL AND signed_at IS NOT NULL AND signed_by<>requested_by));
-- The V011 guard allows review only; sign-off is a second, separate permitted change on a reviewed count.
CREATE OR REPLACE FUNCTION medicuria_operations.guard_stock_count() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.count_id,OLD.cell_id,OLD.facility_id,OLD.item_id,OLD.lot_code,OLD.bin_code,
     OLD.expected_on_hand,OLD.expected_reserved,OLD.counted_on_hand,OLD.stock_version,
     OLD.requested_by,OLD.command_id,OLD.requested_at)
 IS DISTINCT FROM
    (NEW.count_id,NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code,
     NEW.expected_on_hand,NEW.expected_reserved,NEW.counted_on_hand,NEW.stock_version,
     NEW.requested_by,NEW.command_id,NEW.requested_at)
 THEN RAISE EXCEPTION 'immutable_count_fields'; END IF;
 IF OLD.signed_by IS NOT NULL
    AND (OLD.signed_by,OLD.signed_at) IS DISTINCT FROM (NEW.signed_by,NEW.signed_at)
 THEN RAISE EXCEPTION 'immutable_count_signoff'; END IF;
 IF OLD.state='PENDING' AND NEW.state<>'PENDING' THEN
  IF NEW.reviewed_by=OLD.requested_by THEN RAISE EXCEPTION 'invalid_count_review'; END IF;
  RETURN NEW;
 END IF;
 -- Sign-off only: state, reviewers and quantities unchanged, first signature by another person.
 IF OLD.state=NEW.state
    AND OLD.reviewed_by IS NOT DISTINCT FROM NEW.reviewed_by
    AND OLD.reviewed_at IS NOT DISTINCT FROM NEW.reviewed_at
    AND OLD.signed_by IS NULL AND NEW.signed_by IS NOT NULL
    AND NEW.signed_at IS NOT NULL AND NEW.signed_by<>OLD.requested_by
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'invalid_count_review';
END $$;

ALTER TABLE medicuria_operations.procurement_returns
 ADD COLUMN credit_note_ref varchar(160),
 ADD COLUMN credit_state varchar(16) NOT NULL DEFAULT 'EXPECTED' CHECK(credit_state IN('EXPECTED','RECEIVED','REPLACED','WAIVED')),
 ADD COLUMN credit_recorded_by uuid,
 ADD COLUMN credit_recorded_at timestamptz,
 ADD CONSTRAINT procurement_returns_credit_consistency
   CHECK((credit_state='EXPECTED' AND credit_recorded_by IS NULL AND credit_recorded_at IS NULL)
      OR (credit_state<>'EXPECTED' AND credit_recorded_by IS NOT NULL AND credit_recorded_at IS NOT NULL));
GRANT UPDATE(credit_note_ref,credit_state,credit_recorded_by,credit_recorded_at)
 ON medicuria_operations.procurement_returns TO medicuria_operations_runtime;

-- ---------------------------------------------------------------- RLS and grants for the new registers
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stock_item_profiles','stock_item_costs','stock_intake_holds','stock_count_freezes']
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
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_item_profiles TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_item_costs TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_intake_holds TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_count_freezes TO medicuria_operations_runtime;
COMMIT;
