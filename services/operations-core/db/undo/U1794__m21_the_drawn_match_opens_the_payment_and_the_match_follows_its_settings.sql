-- MEDICURIA U1794 (operations-core) - takes V1794 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a match has a difference in its amounts or was made by the person who asked for the goods or recorded the invoice: the earlier checks
-- would refuse such a row. Afterwards only the match of the purchase record opens a payment again. Lost: the stamps; every match, form and payment stays.
-- The migrator's list (medicuria_migrator.applied) still names V1794 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.procurement_matches IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_matches m WHERE m.invoice_minor<>m.accepted_minor
   OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_invoices v WHERE v.cell_id=m.cell_id AND v.facility_id=m.facility_id AND v.item_id=m.item_id AND v.recorded_by=m.matched_by)
   OR EXISTS(SELECT 1 FROM medicuria_operations.items q WHERE q.cell_id=m.cell_id AND q.facility_id=m.facility_id AND q.id=m.item_id AND q.created_by=m.matched_by)) THEN
  RAISE EXCEPTION 'a match uses the rules of V1794: keep it'; END IF;
END $u$;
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
CREATE OR REPLACE FUNCTION medicuria_operations.m21_match_sod() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_invoices i
     WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.item_id=NEW.item_id
       AND i.recorded_by=NEW.matched_by)
    OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipts r
     WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.item_id=NEW.item_id
       AND r.received_by=NEW.matched_by)
    OR EXISTS(SELECT 1 FROM medicuria_operations.items q
     WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.id=NEW.item_id
       AND q.created_by=NEW.matched_by) THEN
  RAISE EXCEPTION 'm21_match_segregation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
DROP FUNCTION medicuria_operations.m21_invoice_match_stands(uuid,uuid,uuid);
ALTER TABLE medicuria_operations.procurement_matches DROP CONSTRAINT procurement_matches_within_tolerance,
 ADD CONSTRAINT procurement_matches_check1 CHECK(invoice_minor=accepted_minor),
 DROP COLUMN single_person_allowed, DROP COLUMN tolerance_percent;
COMMIT;
