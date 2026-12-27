-- MEDICURIA U1741 (operations-core) - takes V1741 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person took both steps of a decision: the earlier checks would refuse such a row. Afterwards another person decides in every case
-- again. Lost: the stamps; the rows, their amounts and the audit records stay. Values stored for the settings stay in facility_settings, unused.
-- The migrator's list (medicuria_migrator.applied) still names V1741 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.items,
 medicuria_operations.procurement_supplier_payments IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.items WHERE module_id='M21' AND status='MATCHED' AND last_actor=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_supplier_payments p JOIN medicuria_operations.procurement_invoices v USING(cell_id,facility_id,invoice_ref) WHERE p.recorded_by=v.recorded_by) THEN
  RAISE EXCEPTION 'one person took both steps: keep V1741'; END IF;
END $u$;
DROP TRIGGER a_m21_match_person_rule ON medicuria_operations.items;
DROP FUNCTION medicuria_operations.m21_match_person_rule();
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
ALTER TABLE medicuria_operations.items DROP COLUMN match_single_person_allowed;
CREATE OR REPLACE FUNCTION medicuria_operations.procurement_supplier_payment_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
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
ALTER TABLE medicuria_operations.procurement_supplier_payments DROP COLUMN single_person_allowed;
COMMIT;
