-- MEDICURIA V1730 (M21, additive): whether a purchase request is approved by another person than the one who asked is the hospital's choice (owner decision, 27 December 2026).
--  * Until now the person who asked for a purchase could never approve or refuse it (V022), nor give the first of two signatures (V1020).
--  * Setting M21 requisition_approval_needs_second_person (ships 1, as before). 0: the same person may, with the right to approve purchases.
--  * A declared conflict of interest still stops the approval, and the match of the invoice keeps its own setting (V1741).
--  * V1741 writes the function m21_requisition_sod again: it keeps the clause added here.
-- The setting asks for a second person by its name, so switching it off takes a reason and another person (V1666).
-- The rule in force is stamped on the row, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting), V1020 and V1726. Undo: U1730.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.items ADD COLUMN approval_single_person_allowed boolean;
COMMENT ON COLUMN medicuria_operations.items.approval_single_person_allowed IS 'M21 purchase requests only: requisition_approval_needs_second_person was 0 when the request was approved or refused';
ALTER TABLE medicuria_operations.m21_requisition_signatures ADD COLUMN requester_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m21_requisition_signatures.requester_allowed IS 'M21 requisition_approval_needs_second_person was 0 when the first signature was given';
-- Runs before m21_requisition_sod (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m21_approval_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.approval_single_person_allowed:=OLD.approval_single_person_allowed;
 IF NEW.record_type='REQUISITION' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN('APPROVED','REJECTED') THEN
  NEW.approval_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','requisition_approval_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_approval_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_approval_person_rule BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW WHEN (NEW.module_id='M21') EXECUTE FUNCTION medicuria_operations.m21_approval_person_rule();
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
-- The guard of V1020, stamping and reading the choice.
CREATE OR REPLACE FUNCTION medicuria_operations.m21_signature_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm21_signature_immutable' USING ERRCODE='55000'; END IF;
 NEW.requester_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','requisition_approval_needs_second_person',1)=0;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.items q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.id=NEW.item_id
     AND q.module_id='M21' AND q.record_type='REQUISITION' AND q.status='SUBMITTED' AND (q.created_by<>NEW.signer OR NEW.requester_allowed)) THEN
  RAISE EXCEPTION 'm21_first_signature_refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
