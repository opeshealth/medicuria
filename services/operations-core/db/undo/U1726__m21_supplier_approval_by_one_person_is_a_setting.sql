-- MEDICURIA U1726 (operations-core) - takes V1726 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1726 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m21_requisition_sod() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.module_id<>'M21' THEN RETURN NEW; END IF;
 IF NEW.created_by<>OLD.created_by THEN
  RAISE EXCEPTION 'm21_requester_immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status IN('APPROVED','REJECTED','MATCHED','SUPPLIER_QUALIFIED','SUPPLIER_SUSPENDED')
    AND NEW.last_actor=NEW.created_by THEN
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
CREATE OR REPLACE FUNCTION medicuria_operations.procurement_office_forms_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'procurement_form_never_deleted' USING ERRCODE='42501'; END IF;
 IF OLD.state<>'PENDING' OR NEW.state NOT IN('SIGNED','REFUSED')
    OR (NEW.form_id,NEW.cell_id,NEW.facility_id,NEW.form_kind,NEW.subject_id,NEW.counterpart_id,NEW.fields,NEW.amount_minor,NEW.currency,
        NEW.needs_sign,NEW.single_person_allowed,NEW.recorded_by,NEW.command_id,NEW.recorded_at)
       IS DISTINCT FROM
       (OLD.form_id,OLD.cell_id,OLD.facility_id,OLD.form_kind,OLD.subject_id,OLD.counterpart_id,OLD.fields,OLD.amount_minor,OLD.currency,
        OLD.needs_sign,OLD.single_person_allowed,OLD.recorded_by,OLD.command_id,OLD.recorded_at) THEN
  RAISE EXCEPTION 'procurement_form_append_only' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER a_m21_supplier_person_rule ON medicuria_operations.items;
DROP FUNCTION medicuria_operations.m21_supplier_person_rule();
DROP TRIGGER a_m21_supplier_form_person_rule ON medicuria_operations.procurement_office_forms;
DROP FUNCTION medicuria_operations.m21_supplier_form_person_rule();
ALTER TABLE medicuria_operations.items
 DROP COLUMN supplier_single_person_allowed;
COMMIT;
