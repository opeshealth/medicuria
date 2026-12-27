-- MEDICURIA V1726 (M21, additive): whether a supplier is approved by another person than the one who registered it is the hospital's choice.
--  * Until now the person who registered a supplier could never approve, suspend or reinstate it, or confirm a change they asked for (V022, V980).
--  * Setting M21 supplier_approval_needs_second_person (ships 1, as before). 0: the same person may, with the right to approve suppliers.
--  * A supplier form keeps the stamp of procurement_forms_single_person_allowed from the day it was written; this setting is added to it at the decision, so a form that already waits can be decided too.
--  * Purchase requests, orders, supplier bills and payments are not touched: their approval keeps its own rules.
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1726.
BEGIN;
ALTER TABLE medicuria_operations.items
 ADD COLUMN supplier_single_person_allowed boolean;
COMMENT ON COLUMN medicuria_operations.items.supplier_single_person_allowed IS 'M21 suppliers only: supplier_approval_needs_second_person was 0 when the supplier was approved, suspended or reinstated';
-- Runs before m21_requisition_sod (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m21_supplier_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.supplier_single_person_allowed:=OLD.supplier_single_person_allowed;
 IF NEW.record_type='SUPPLIER' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN('SUPPLIER_QUALIFIED','SUPPLIER_SUSPENDED') THEN
  NEW.supplier_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_approval_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_supplier_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_supplier_person_rule BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW WHEN (NEW.module_id='M21') EXECUTE FUNCTION medicuria_operations.m21_supplier_person_rule();
-- The guard of V022, reading the stamp for suppliers only.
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
CREATE FUNCTION medicuria_operations.m21_supplier_form_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='PENDING' AND NEW.state IN('SIGNED','REFUSED') AND NEW.form_kind IN('SUPPLIER_REGISTRATION','SUPPLIER_EDIT','SUPPLIER_STATUS') THEN
  NEW.single_person_allowed:=OLD.single_person_allowed OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_approval_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_supplier_form_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_supplier_form_person_rule BEFORE UPDATE ON medicuria_operations.procurement_office_forms
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_supplier_form_person_rule();
-- The guard of V980: the stamp of a supplier form may change once, with its decision; the trigger above is the only writer.
CREATE OR REPLACE FUNCTION medicuria_operations.procurement_office_forms_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'procurement_form_never_deleted' USING ERRCODE='42501'; END IF;
 IF OLD.state<>'PENDING' OR NEW.state NOT IN('SIGNED','REFUSED')
    OR (NEW.form_id,NEW.cell_id,NEW.facility_id,NEW.form_kind,NEW.subject_id,NEW.counterpart_id,NEW.fields,NEW.amount_minor,NEW.currency,
        NEW.needs_sign,NEW.recorded_by,NEW.command_id,NEW.recorded_at)
       IS DISTINCT FROM
       (OLD.form_id,OLD.cell_id,OLD.facility_id,OLD.form_kind,OLD.subject_id,OLD.counterpart_id,OLD.fields,OLD.amount_minor,OLD.currency,
        OLD.needs_sign,OLD.recorded_by,OLD.command_id,OLD.recorded_at)
    OR (NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed AND NEW.form_kind NOT IN('SUPPLIER_REGISTRATION','SUPPLIER_EDIT','SUPPLIER_STATUS')) THEN
  RAISE EXCEPTION 'procurement_form_append_only' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
COMMIT;
