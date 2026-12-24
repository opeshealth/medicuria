-- V1294 (M22 and M21, additive): what the stock office hand-offs need so the next person can act (docs/drawings/7-stock-office.html).
--  1. Held stock can be destroyed: a recall hold keeps its quantity and records how much of it was disposed of. Closing never gives that back.
--  2. The held-quantity check (V144, V520, V524) read a column its row does not have when it ran for stock_intake_holds and stock_recalls.
--     A quarantined delivery and the closing of a recall could therefore not be committed. The rule is the same, it now finds the item.
--  3. A quarantine is no longer kept as a recall (kind QUARANTINE), because releasing one is normal and releasing a recalled batch is not.
--  4. A department answers a recall with the quantity it found (one row per department, only ever added).
--  5. An order can be marked as sent to the supplier (ORDER_SENT), once.
--  6. A delivery is refused by the database for a rejected or cancelled order, and for one not yet approved when the hospital's setting,
--     stamped on the receipt, asks for the approval.
--  7. A planned count has its sheet: the batches to count, each linked to the count that answered it.
--  8. Donations and loans keep the batch, expiry and bin that approval puts into stock; a kit line can be changed or removed from its kit.
--  9. One command may write one ledger row for each batch and bin it touches. V003 allowed one row in all, so a pick of two batches failed.
BEGIN;

-- The migration owner may be a non-superuser: FORCE row-level security would hide the rows of the single backfill below. It is lifted for
-- the owner inside this transaction only and restored before COMMIT (as V144).
ALTER TABLE medicuria_operations.stock_recalls NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_office_forms NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- 1. disposed part of a recall hold
ALTER TABLE medicuria_operations.stock_recall_holds
 ADD COLUMN disposed_quantity bigint NOT NULL DEFAULT 0,
 ADD CONSTRAINT stock_recall_holds_disposed CHECK(disposed_quantity>=0 AND disposed_quantity<=quantity);
-- quantity grows only when more of a recalled batch comes back (a loan returned while the recall is open).
GRANT UPDATE(quantity,disposed_quantity) ON medicuria_operations.stock_recall_holds TO medicuria_operations_runtime;
CREATE FUNCTION medicuria_operations.m22_recall_hold_only_grows() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF NEW.quantity<OLD.quantity OR NEW.disposed_quantity<OLD.disposed_quantity
 THEN RAISE EXCEPTION 'm22_recall_hold_immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m22_recall_hold_only_grows BEFORE UPDATE ON medicuria_operations.stock_recall_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_recall_hold_only_grows();
REVOKE ALL ON FUNCTION medicuria_operations.m22_recall_hold_only_grows() FROM PUBLIC;

-- ---------------------------------------------------------------- 2. held quantity check
-- Held = undecided returns + what is left of open recall holds + deliveries waiting for inspection.
CREATE OR REPLACE FUNCTION medicuria_operations.m22_check_return_held() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE k jsonb; item uuid; cell uuid; fac uuid; lot text; bin text; expected bigint; actual bigint;
BEGIN
 IF TG_OP='DELETE' THEN k:=to_jsonb(OLD); ELSE k:=to_jsonb(NEW); END IF;
 IF TG_TABLE_NAME='stock_movements' THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_return_holds WHERE movement_id=(k->>'movement_id')::uuid)
  THEN RAISE EXCEPTION 'm22_return_must_be_quarantined' USING ERRCODE='23514'; END IF;
 END IF;
 -- An intake hold names its item stock_item_id; every other table names it item_id.
 item:=COALESCE(k->>'item_id',k->>'stock_item_id')::uuid; cell:=(k->>'cell_id')::uuid; fac:=(k->>'facility_id')::uuid;
 lot:=k->>'lot_code'; bin:=k->>'bin_code';
 SELECT b.held INTO actual FROM medicuria_operations.stock_balances b
  WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)=(cell,fac,item,lot,bin);
 IF actual IS NULL THEN RETURN NULL; END IF;
 SELECT COALESCE(sum(h.quantity),0)::bigint INTO expected FROM (
   SELECT rt.quantity FROM medicuria_operations.stock_return_holds rt
    WHERE (rt.cell_id,rt.facility_id,rt.item_id,rt.lot_code,rt.bin_code)=(cell,fac,item,lot,bin) AND rt.state='HELD'
   UNION ALL
   SELECT rh.quantity-rh.disposed_quantity FROM medicuria_operations.stock_recall_holds rh
    JOIN medicuria_operations.stock_recalls r ON r.recall_id=rh.recall_id
    WHERE (rh.cell_id,rh.facility_id,rh.item_id,rh.lot_code,rh.bin_code)=(cell,fac,item,lot,bin) AND r.status='OPEN'
   UNION ALL
   SELECT ih.quantity FROM medicuria_operations.stock_intake_holds ih
    WHERE (ih.cell_id,ih.facility_id,ih.stock_item_id,ih.lot_code,ih.bin_code)=(cell,fac,item,lot,bin) AND ih.state='HELD'
 ) h;
 IF actual IS DISTINCT FROM expected
 THEN RAISE EXCEPTION 'm22_held_quantity_mismatch' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
-- A recall names a batch, not an item and bin: its closing is checked against each of its holds.
CREATE FUNCTION medicuria_operations.m22_check_recall_closed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE h record; expected bigint; actual bigint;
BEGIN
 FOR h IN SELECT x.cell_id,x.facility_id,x.item_id,x.lot_code,x.bin_code
   FROM medicuria_operations.stock_recall_holds x WHERE x.recall_id=NEW.recall_id LOOP
  SELECT b.held INTO actual FROM medicuria_operations.stock_balances b
   WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)=(h.cell_id,h.facility_id,h.item_id,h.lot_code,h.bin_code);
  SELECT COALESCE((SELECT sum(rt.quantity) FROM medicuria_operations.stock_return_holds rt
     WHERE (rt.cell_id,rt.facility_id,rt.item_id,rt.lot_code,rt.bin_code)=(h.cell_id,h.facility_id,h.item_id,h.lot_code,h.bin_code) AND rt.state='HELD'),0)
   +COALESCE((SELECT sum(rh.quantity-rh.disposed_quantity) FROM medicuria_operations.stock_recall_holds rh
     JOIN medicuria_operations.stock_recalls r ON r.recall_id=rh.recall_id
     WHERE (rh.cell_id,rh.facility_id,rh.item_id,rh.lot_code,rh.bin_code)=(h.cell_id,h.facility_id,h.item_id,h.lot_code,h.bin_code) AND r.status='OPEN'),0)
   +COALESCE((SELECT sum(ih.quantity) FROM medicuria_operations.stock_intake_holds ih
     WHERE (ih.cell_id,ih.facility_id,ih.stock_item_id,ih.lot_code,ih.bin_code)=(h.cell_id,h.facility_id,h.item_id,h.lot_code,h.bin_code) AND ih.state='HELD'),0)
   INTO expected;
  IF actual IS DISTINCT FROM expected
  THEN RAISE EXCEPTION 'm22_held_quantity_mismatch' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION medicuria_operations.m22_check_recall_closed() FROM PUBLIC;
DROP TRIGGER m22_recall_status_reconciles ON medicuria_operations.stock_recalls;
CREATE CONSTRAINT TRIGGER m22_recall_status_reconciles AFTER UPDATE OF status ON medicuria_operations.stock_recalls
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_check_recall_closed();

-- ---------------------------------------------------------------- 3. quarantine is not a recall
ALTER TABLE medicuria_operations.stock_recalls DROP CONSTRAINT stock_recalls_kind_check;
ALTER TABLE medicuria_operations.stock_recalls ADD CONSTRAINT stock_recalls_kind_check CHECK(kind IN('RECALL','EXCURSION','QUARANTINE'));
-- Holds that the Quarantine form opened in the same step (V900) take their real kind; nothing else about them changes.
UPDATE medicuria_operations.stock_recalls r SET kind='QUARANTINE'
 WHERE r.kind='RECALL' AND EXISTS(SELECT 1 FROM medicuria_operations.stock_office_forms f
  WHERE f.cell_id=r.cell_id AND f.facility_id=r.facility_id AND f.form_kind='QUARANTINE' AND f.subject_ref=r.lot_code
   AND f.recorded_by=r.started_by AND f.recorded_at BETWEEN r.created_at-interval '1 minute' AND r.created_at+interval '1 minute');
ALTER TABLE medicuria_operations.stock_recalls FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_office_forms FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- 4. department answers to a recall
CREATE TABLE medicuria_operations.stock_recall_answers(
 recall_id uuid NOT NULL REFERENCES medicuria_operations.stock_recalls(recall_id),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 unit_code varchar(160) NOT NULL CHECK(btrim(unit_code)<>''),
 quantity_received bigint NOT NULL CHECK(quantity_received>=1),
 quantity_found bigint NOT NULL,
 answered_by uuid NOT NULL,
 command_id uuid NOT NULL,
 answered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(recall_id,unit_code),
 UNIQUE(cell_id,facility_id,answered_by,command_id),
 CONSTRAINT stock_recall_answers_found CHECK(quantity_found>=0 AND quantity_found<=quantity_received)
);

-- ---------------------------------------------------------------- 5 and 6. orders: sent, and received only when allowed
ALTER TABLE medicuria_operations.procurement_office_forms DROP CONSTRAINT procurement_office_forms_form_kind_check;
ALTER TABLE medicuria_operations.procurement_office_forms ADD CONSTRAINT procurement_office_forms_form_kind_check CHECK(form_kind IN(
  'SUPPLIER_REGISTRATION','SUPPLIER_EDIT','STATEMENT_TOTAL','CATEGORY_EDIT','CONTRACT_EXTEND','CONTRACT_END',
  'INVOICE_MATCH','QUOTATION_TERMS','QUOTATION_CHOICE','ORDER_APPROVAL','ORDER_REJECTION','ORDER_CANCEL','ORDER_SENT'));
CREATE UNIQUE INDEX procurement_office_forms_sent_once ON medicuria_operations.procurement_office_forms(cell_id,facility_id,subject_id)
 WHERE form_kind='ORDER_SENT';
-- The hospital's setting order_approval_before_receipt as it was when the delivery was recorded. Earlier deliveries keep false.
ALTER TABLE medicuria_operations.procurement_receipts ADD COLUMN order_approval_required boolean NOT NULL DEFAULT false;
CREATE FUNCTION medicuria_operations.m21_receipt_order_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id
   AND f.subject_id=NEW.item_id AND f.form_kind IN('ORDER_REJECTION','ORDER_CANCEL'))
 THEN RAISE EXCEPTION 'm21_order_refused_or_cancelled' USING ERRCODE='23514'; END IF;
 IF NEW.order_approval_required AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=NEW.cell_id
   AND f.facility_id=NEW.facility_id AND f.subject_id=NEW.item_id AND f.form_kind='ORDER_APPROVAL')
 THEN RAISE EXCEPTION 'm21_order_not_approved' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m21_receipt_order_guard BEFORE INSERT ON medicuria_operations.procurement_receipts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_receipt_order_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m21_receipt_order_guard() FROM PUBLIC;

-- ---------------------------------------------------------------- 7. count sheets
CREATE TABLE medicuria_operations.stock_count_sheet_lines(
 form_id uuid NOT NULL REFERENCES medicuria_operations.stock_office_forms(form_id),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no>=1),
 item_id uuid NOT NULL,
 lot_code varchar(160) NOT NULL,
 bin_code varchar(160) NOT NULL,
 -- The count that answered this line; a refused count is replaced by the recount.
 count_id uuid REFERENCES medicuria_operations.stock_counts(count_id),
 remark varchar(500),
 PRIMARY KEY(form_id,line_no),
 UNIQUE(form_id,item_id,lot_code,bin_code),
 FOREIGN KEY(cell_id,facility_id,item_id,lot_code,bin_code)
  REFERENCES medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code)
);
CREATE INDEX stock_count_sheet_lines_count ON medicuria_operations.stock_count_sheet_lines(count_id);
CREATE INDEX stock_count_sheet_lines_balance ON medicuria_operations.stock_count_sheet_lines(cell_id,facility_id,item_id,lot_code,bin_code);

-- ---------------------------------------------------------------- 8. donations, loans and kits
ALTER TABLE medicuria_operations.stock_donations
 ADD COLUMN lot_code varchar(160), ADD COLUMN bin_code varchar(160);
ALTER TABLE medicuria_operations.stock_loans
 ADD COLUMN lot_code varchar(160), ADD COLUMN bin_code varchar(160), ADD COLUMN expiry_date date;
-- "Quantity 0 removes the item": the line is kept and marked, never deleted.
ALTER TABLE medicuria_operations.stock_kit_lines ADD COLUMN active boolean NOT NULL DEFAULT true;
GRANT UPDATE(quantity_per_kit,active) ON medicuria_operations.stock_kit_lines TO medicuria_operations_runtime;

-- ---------------------------------------------------------------- 9. one ledger row per command, batch, bin and movement
CREATE UNIQUE INDEX stock_movement_exactly_once_leg ON medicuria_operations.stock_movements
 (cell_id,facility_id,actor_id,command_id,item_id,lot_code,bin_code,movement);
DROP INDEX medicuria_operations.stock_movement_exactly_once;

-- ---------------------------------------------------------------- row-level security and grants of the new tables
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stock_recall_answers','stock_count_sheet_lines']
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
-- Answers are only ever added; a sheet line changes only in the count that answers it.
GRANT SELECT,INSERT ON medicuria_operations.stock_recall_answers TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE(count_id,remark) ON medicuria_operations.stock_count_sheet_lines TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
