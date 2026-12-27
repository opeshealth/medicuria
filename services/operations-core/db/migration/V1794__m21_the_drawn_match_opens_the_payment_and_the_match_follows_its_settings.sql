-- MEDICURIA V1794 (M21, additive): the match of a supplier's invoice follows the settings of the hospital, whichever page made it.
--  * supplier_payment_needs_match: the match decided on the invoice page (INVOICE_MATCH form, V980) opens the payment too. Until now only the older
--    match of the purchase record (procurement_matches, V020) did, so an invoice shown as matched was refused at its payment.
--  * supplier_invoice_needs_second_person: with 0, the person who asked for the goods or recorded the invoice may match it (V022 always refused them).
--    Shipped 1: nothing changes. A form counts for the payment only when neither of the two decided it, unless the setting is 0. Whoever received
--    the goods still never matches on the purchase record.
--  * match_tolerance_percent: the match of the purchase record accepts the same difference as the invoice page. Until now it had to be 0.
-- The rules in force are stamped on the match, always from the settings and never from what the writer sent. No stored row changes. The earlier
-- service keeps working: it sends only equal amounts and other people. Needs V020, V022, V980, V1326 and V1741. Undo: U1794.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.procurement_matches
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN tolerance_percent integer NOT NULL DEFAULT 0 CHECK(tolerance_percent BETWEEN 0 AND 50);
COMMENT ON COLUMN medicuria_operations.procurement_matches.single_person_allowed IS 'M21 supplier_invoice_needs_second_person was 0 when the invoice was matched';
COMMENT ON COLUMN medicuria_operations.procurement_matches.tolerance_percent IS 'M21 match_tolerance_percent when the invoice was matched';
-- V020 gave its check no name, so it is found by what it says.
DO $d$ DECLARE c text; BEGIN
 SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='medicuria_operations.procurement_matches'::regclass AND contype='c'
  AND pg_get_constraintdef(oid) ~ '\(*invoice_minor = accepted_minor\)*';
 EXECUTE format('ALTER TABLE medicuria_operations.procurement_matches DROP CONSTRAINT %I',c);
END $d$;
ALTER TABLE medicuria_operations.procurement_matches ADD CONSTRAINT procurement_matches_within_tolerance
 CHECK(abs(invoice_minor::numeric-accepted_minor)*100<=ordered_minor::numeric*tolerance_percent);
CREATE OR REPLACE FUNCTION medicuria_operations.m21_match_sod() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_invoice_needs_second_person',1)=0;
 NEW.tolerance_percent:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','match_tolerance_percent',2);
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipts r
     WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.item_id=NEW.item_id
       AND r.received_by=NEW.matched_by)
    OR NOT NEW.single_person_allowed AND (EXISTS(SELECT 1 FROM medicuria_operations.procurement_invoices i
     WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.item_id=NEW.item_id
       AND i.recorded_by=NEW.matched_by)
    OR EXISTS(SELECT 1 FROM medicuria_operations.items q
     WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.id=NEW.item_id
       AND q.created_by=NEW.matched_by)) THEN
  RAISE EXCEPTION 'm21_match_segregation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
-- Whether the invoice of a purchase has a match that opens its payment. Read by the payment rule below and by the service, so both say the same.
CREATE FUNCTION medicuria_operations.m21_invoice_match_stands(p_cell uuid,p_facility uuid,p_item uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_operations.procurement_matches m WHERE m.cell_id=p_cell AND m.facility_id=p_facility AND m.item_id=p_item)
  OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f
   JOIN medicuria_operations.procurement_invoices v ON v.cell_id=f.cell_id AND v.facility_id=f.facility_id AND v.item_id=f.subject_id
   JOIN medicuria_operations.items q ON q.cell_id=f.cell_id AND q.facility_id=f.facility_id AND q.id=f.subject_id
   WHERE f.cell_id=p_cell AND f.facility_id=p_facility AND f.subject_id=p_item AND f.form_kind='INVOICE_MATCH' AND f.fields->>'outcome'='MATCHED'
    AND (f.recorded_by NOT IN(v.recorded_by,q.created_by)
     OR medicuria_operations.hospital_setting(p_cell,p_facility,'M21','supplier_invoice_needs_second_person',1)=0)
    AND (f.single_person_allowed OR NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipts r
     WHERE r.cell_id=f.cell_id AND r.facility_id=f.facility_id AND r.item_id=f.subject_id AND r.received_by=f.recorded_by)))
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_invoice_match_stands(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m21_invoice_match_stands(uuid,uuid,uuid) TO medicuria_operations_runtime;
-- the V1741 rule; only the match it asks for is read by the function above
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
 IF NEW.match_required AND NOT medicuria_operations.m21_invoice_match_stands(v.cell_id,v.facility_id,v.item_id) THEN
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
