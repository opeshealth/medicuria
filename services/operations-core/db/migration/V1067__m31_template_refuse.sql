-- MEDICURIA V1067 (M31, additive): drawing 15 "Forms and document templates" Refuse step.
-- A template sent for approval (APPROVED in the service, "Waiting for approval" on the drawing) may be REFUSED by a second person
-- (ModuleCatalog step check(): the actor must differ from the last actor). A refused template stays frozen as evidence; a corrected one is a
-- NEW template item naming it in supersedesTemplateRef ("New version"), which the V070 supersession trigger now also accepts for REJECTED.
-- Replaces the V070 functions with the same rules plus the APPROVED->REJECTED transition. Rollback: re-run the V070 function bodies.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m31_definition_immutable() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.status<>'DRAFT' THEN RAISE EXCEPTION 'm31_definition_immutable_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN OLD;
 END IF;
 IF NEW.id<>OLD.id OR NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id
    OR NEW.module_id<>OLD.module_id OR NEW.record_type<>OLD.record_type
    OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at THEN
  RAISE EXCEPTION 'm31_definition_identity_immutable' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status='DRAFT' THEN
  IF NEW.status NOT IN('DRAFT','APPROVED') THEN
   RAISE EXCEPTION 'm31_definition_invalid_status_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.fields IS DISTINCT FROM OLD.fields THEN
  RAISE EXCEPTION 'm31_definition_content_frozen' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NOT ((OLD.status='APPROVED' AND NEW.status IN('PUBLISHED','REJECTED')) OR (OLD.status='PUBLISHED' AND NEW.status='RETIRED')) THEN
  RAISE EXCEPTION 'm31_definition_invalid_status_transition' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION medicuria_operations.m31_template_supersession() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE sup text; base medicuria_operations.items%ROWTYPE;
BEGIN
 sup:=NEW.fields->>'supersedesTemplateRef';
 IF sup IS NULL THEN RETURN NEW; END IF;
 IF sup !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
  RAISE EXCEPTION 'm31_template_supersession_invalid_ref'; END IF;
 SELECT * INTO base FROM medicuria_operations.items
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=sup::uuid
  AND module_id='M31' AND record_type='TEMPLATE';
 IF NOT FOUND OR base.id=NEW.id THEN RAISE EXCEPTION 'm31_template_supersession_target_missing'; END IF;
 IF base.status NOT IN('APPROVED','PUBLISHED','RETIRED','REJECTED') THEN
  RAISE EXCEPTION 'm31_template_supersession_target_not_frozen'; END IF;
 RETURN NEW;
END $f$;
COMMIT;
