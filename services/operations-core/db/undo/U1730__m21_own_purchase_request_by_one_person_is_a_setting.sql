-- MEDICURIA U1730 (operations-core) - takes V1730 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- When V1741 is in place, take it back first (U1741): both write m21_requisition_sod.
-- The migrator's list (medicuria_migrator.applied) still names V1730 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_m21_approval_person_rule ON medicuria_operations.items;
DROP FUNCTION medicuria_operations.m21_approval_person_rule();
CREATE OR REPLACE FUNCTION medicuria_operations.m21_requisition_sod() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.module_id<>'M21' THEN RETURN NEW; END IF;
 IF NEW.created_by<>OLD.created_by THEN
  RAISE EXCEPTION 'm21_requester_immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status IN('APPROVED','REJECTED','MATCHED','SUPPLIER_QUALIFIED','SUPPLIER_SUSPENDED')
    AND NEW.last_actor=NEW.created_by
    AND NOT (NEW.status IN('SUPPLIER_QUALIFIED','SUPPLIER_SUSPENDED') AND COALESCE(NEW.supplier_single_person_allowed,false)) THEN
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
CREATE OR REPLACE FUNCTION medicuria_operations.m21_signature_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm21_signature_immutable' USING ERRCODE='55000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.items q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.id=NEW.item_id
     AND q.module_id='M21' AND q.record_type='REQUISITION' AND q.status='SUBMITTED' AND q.created_by<>NEW.signer) THEN
  RAISE EXCEPTION 'm21_first_signature_refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.items DROP COLUMN approval_single_person_allowed;
ALTER TABLE medicuria_operations.m21_requisition_signatures DROP COLUMN requester_allowed;
COMMIT;
