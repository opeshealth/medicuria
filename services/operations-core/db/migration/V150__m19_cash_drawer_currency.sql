-- M19 V150: cash moves only through the acting cashier's own OPEN drawer, in that drawer's currency (ISO 4217 code; no conversion).
-- Backstop for CashierService: V122/V123 tie shift_id to the facility only, so a refund could be booked on a drawer in another currency.
-- Existing rows are not rewritten. FOR SHARE serializes with the FOR UPDATE lock taken by close-out.
BEGIN;
CREATE FUNCTION medicuria_operations.m19_cash_drawer_check(p_cell uuid,p_facility uuid,p_shift uuid,p_cashier uuid,p_currency char(3),p_cash boolean)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE drawer medicuria_operations.m19_shifts%ROWTYPE;
BEGIN
 IF p_shift IS NULL AND NOT p_cash THEN RETURN; END IF;
 SELECT * INTO drawer FROM medicuria_operations.m19_shifts WHERE cell_id=p_cell AND facility_id=p_facility AND shift_id=p_shift FOR SHARE;
 IF drawer.status IS DISTINCT FROM 'OPEN' OR drawer.cashier_id IS DISTINCT FROM p_cashier THEN
  RAISE EXCEPTION 'm19_cash_drawer_required' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF drawer.currency IS DISTINCT FROM p_currency THEN
  RAISE EXCEPTION 'm19_cash_drawer_currency_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
END $f$;

-- shift_id, currency and tender_code of a payment are frozen after insert (m19_payment_guard), so insert is the only place to check
CREATE FUNCTION medicuria_operations.m19_payment_cash_drawer() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM medicuria_operations.m19_cash_drawer_check(NEW.cell_id,NEW.facility_id,NEW.shift_id,NEW.created_by,NEW.currency,
  EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=NEW.cell_id AND t.facility_id=NEW.facility_id AND t.code=NEW.tender_code AND t.kind='CASH'));
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_payment_cash_drawer BEFORE INSERT ON medicuria_operations.m19_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_payment_cash_drawer();

-- runs after m19_refund_guard (trigger name order); a drawer can only be recorded by the cashier who settles
CREATE FUNCTION medicuria_operations.m19_refund_settle_drawer() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM medicuria_operations.m19_cash_drawer_check(NEW.cell_id,NEW.facility_id,NEW.shift_id,NEW.settled_by,NEW.currency,
  NEW.status='SETTLED' AND EXISTS(SELECT 1 FROM medicuria_operations.m19_payments p JOIN medicuria_operations.m19_tender_types t
   ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.payment_id=NEW.payment_id AND t.kind='CASH'));
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_refund_settle_drawer BEFORE INSERT OR UPDATE ON medicuria_operations.m19_refunds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_refund_settle_drawer();
COMMIT;
