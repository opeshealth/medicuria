-- M21/M22 V1327: supplier payments after the match, stock figures that always have their movement, and the hospital's own day.
-- 1. hospital_today(): the calendar day in the hospital's time zone. The service sets medicuria.zone for each transaction from the facility time
--    zone; without it the time zone of the database session applies, as before.
-- 2. A payment to a supplier is recorded once order, delivery and invoice are matched (setting M21 supplier_payment_needs_match, ships 1, the usual
--    three-way match), and by someone who neither asked for the goods nor received them (setting supplier_payment_separate_people, ships 1). The
--    person who recorded the invoice never records its payment. The values in force are stamped on the payment. A reversal only gives back, so it
--    needs no match.
-- 3. When the service changes the quantity in stock, a stock movement of the same item, batch, place and quantity is written in the same
--    transaction; PostgreSQL refuses the change otherwise.
-- Rows stored before this migration are not changed. Needs V1326 (hospital_setting).
BEGIN;
CREATE FUNCTION medicuria_operations.hospital_today() RETURNS date LANGUAGE sql STABLE AS $f$
 SELECT (now() AT TIME ZONE COALESCE(NULLIF(current_setting('medicuria.zone',true),''),current_setting('TimeZone')))::date
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.hospital_today() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.hospital_today() TO medicuria_operations_runtime;

ALTER TABLE medicuria_operations.procurement_supplier_payments
 ADD COLUMN match_required boolean,
 ADD COLUMN separate_people_required boolean;
CREATE FUNCTION medicuria_operations.procurement_supplier_payment_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE v medicuria_operations.procurement_invoices%ROWTYPE; paid bigint;
BEGIN
 NEW.match_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_payment_needs_match',1)=1;
 NEW.separate_people_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_payment_separate_people',1)=1;
 SELECT * INTO v FROM medicuria_operations.procurement_invoices WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND invoice_ref=NEW.invoice_ref;
 IF NOT FOUND THEN RAISE EXCEPTION 'supplier_invoice_not_found' USING ERRCODE='23514'; END IF;
 IF v.recorded_by=NEW.recorded_by THEN RAISE EXCEPTION 'supplier_payment_same_person' USING ERRCODE='23514'; END IF;
 IF NEW.reverses_payment_id IS NOT NULL THEN RETURN NEW; END IF;
 IF NEW.match_required AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_matches m WHERE m.cell_id=v.cell_id AND m.facility_id=v.facility_id AND m.item_id=v.item_id) THEN
  RAISE EXCEPTION 'supplier_payment_needs_match' USING ERRCODE='23514'; END IF;
 IF NEW.separate_people_required AND (EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.id=v.item_id AND i.created_by=NEW.recorded_by)
   OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipts r WHERE r.cell_id=v.cell_id AND r.facility_id=v.facility_id AND r.item_id=v.item_id AND r.received_by=NEW.recorded_by)) THEN
  RAISE EXCEPTION 'supplier_payment_same_person' USING ERRCODE='23514'; END IF;
 SELECT COALESCE(sum(p.amount_minor),0) INTO paid FROM medicuria_operations.procurement_supplier_payments p
  WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.invoice_ref=NEW.invoice_ref;
 IF paid+NEW.amount_minor>v.amount_minor THEN RAISE EXCEPTION 'supplier_payment_exceeds_balance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER procurement_supplier_payment_rule BEFORE INSERT ON medicuria_operations.procurement_supplier_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.procurement_supplier_payment_rule();

CREATE FUNCTION medicuria_operations.stock_balance_has_movement() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE delta bigint;
BEGIN
 -- The rule is for the service's own role; the hospital's database administrator loads opening figures with a script.
 IF current_user<>'medicuria_operations_runtime' THEN RETURN NULL; END IF;
 IF TG_OP='INSERT' THEN delta:=NEW.on_hand; ELSE delta:=NEW.on_hand-OLD.on_hand; END IF;
 IF delta=0 THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_movements m WHERE m.cell_id=NEW.cell_id AND m.facility_id=NEW.facility_id AND m.item_id=NEW.item_id
   AND m.lot_code=NEW.lot_code AND m.bin_code=NEW.bin_code AND m.quantity=abs(delta) AND m.occurred_at>=transaction_timestamp()
   AND CASE WHEN m.direction IS NOT NULL THEN (m.direction='INCREASE')=(delta>0)
            WHEN m.movement IN('RECEIVE','RETURN','TRANSFER_IN') THEN delta>0
            WHEN m.movement IN('ISSUE','TRANSFER_OUT') THEN delta<0
            ELSE false END) THEN
  RAISE EXCEPTION 'stock_balance_without_movement' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER stock_balance_has_movement AFTER INSERT OR UPDATE OF on_hand ON medicuria_operations.stock_balances
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_balance_has_movement();
COMMIT;
