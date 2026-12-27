-- MEDICURIA V1741 (M21, additive): whether a supplier's invoice needs a second person is the hospital's choice.
--  * Until now the person who asked for a purchase could never match its invoice (V022), and the person who recorded the invoice could never record its
--    payment (V1327). Setting M21 supplier_invoice_needs_second_person (ships 1, as before). 0: the same person may, with the right to the step.
--  * The match itself, the balance still owed and supplier_payment_separate_people (who asked for or received the goods) are not touched.
--  * The setting is itself changed by a proposal with a reason that another person approves (facility_setting_proposals, V1703).
-- The rule in force is stamped on the row, always from the setting and never from what the writer sent; the check reads the stamp. Stored rows are not
-- changed. The earlier service keeps working: it refuses the same person in every case. Needs V1326, V1327, V1726 and V1730 (whose clause m21_requisition_sod keeps). Undo: U1741.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.items ADD COLUMN match_single_person_allowed boolean;
COMMENT ON COLUMN medicuria_operations.items.match_single_person_allowed IS 'M21 purchases only: supplier_invoice_needs_second_person was 0 when the invoice was matched';
-- Runs before m21_requisition_sod (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m21_match_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.match_single_person_allowed:=OLD.match_single_person_allowed;
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status='MATCHED' THEN
  NEW.match_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_invoice_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_match_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_match_person_rule BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW WHEN (NEW.module_id='M21') EXECUTE FUNCTION medicuria_operations.m21_match_person_rule();
CREATE OR REPLACE FUNCTION medicuria_operations.m21_requisition_sod() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.module_id<>'M21' THEN RETURN NEW; END IF;
 IF NEW.created_by<>OLD.created_by THEN
  RAISE EXCEPTION 'm21_requester_immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status IN('APPROVED','REJECTED','MATCHED','SUPPLIER_QUALIFIED','SUPPLIER_SUSPENDED')
    AND NEW.last_actor=NEW.created_by
    AND NOT (NEW.status IN('SUPPLIER_QUALIFIED','SUPPLIER_SUSPENDED') AND COALESCE(NEW.supplier_single_person_allowed,false))
    AND NOT (NEW.status='MATCHED' AND COALESCE(NEW.match_single_person_allowed,false))
    AND NOT (NEW.record_type='REQUISITION' AND NEW.status IN('APPROVED','REJECTED') AND COALESCE(NEW.approval_single_person_allowed,false)) THEN
  RAISE EXCEPTION 'm21_maker_checker' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status='APPROVED' AND EXISTS(
    SELECT 1 FROM medicuria_operations.procurement_conflict_declarations d
    WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.item_id=NEW.id
      AND d.declarant=NEW.last_actor AND d.conflict) THEN
  RAISE EXCEPTION 'm21_conflict_of_interest' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.procurement_supplier_payments ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.procurement_supplier_payments.single_person_allowed IS 'M21 supplier_invoice_needs_second_person was 0 when the payment was recorded';
CREATE OR REPLACE FUNCTION medicuria_operations.procurement_supplier_payment_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE v medicuria_operations.procurement_invoices%ROWTYPE; paid bigint;
BEGIN
 NEW.match_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_payment_needs_match',1)=1;
 NEW.separate_people_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_payment_separate_people',1)=1;
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_invoice_needs_second_person',1)=0;
 SELECT * INTO v FROM medicuria_operations.procurement_invoices WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND invoice_ref=NEW.invoice_ref;
 IF NOT FOUND THEN RAISE EXCEPTION 'supplier_invoice_not_found' USING ERRCODE='23514'; END IF;
 IF v.recorded_by=NEW.recorded_by AND NOT NEW.single_person_allowed THEN RAISE EXCEPTION 'supplier_payment_same_person' USING ERRCODE='23514'; END IF;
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
COMMIT;
