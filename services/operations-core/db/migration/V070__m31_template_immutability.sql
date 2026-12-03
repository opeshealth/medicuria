-- M31 round 2: DB-enforced immutability of approved/published/retired templates and retention-code
-- definitions. Content (fields) may be written while DRAFT and by the DRAFT->APPROVED transition itself;
-- afterwards only status/version/last_actor/updated_at may change along APPROVED->PUBLISHED->RETIRED.
-- An amendment is a NEW template item that names the superseded template (supersedesTemplateRef).
-- Additive: triggers only, scoped by WHEN to M31 TEMPLATE / RETENTION_CODE rows. No existing row is rewritten.
BEGIN;
CREATE FUNCTION medicuria_operations.m31_definition_immutable() RETURNS trigger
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
 IF NOT ((OLD.status='APPROVED' AND NEW.status='PUBLISHED') OR (OLD.status='PUBLISHED' AND NEW.status='RETIRED')) THEN
  RAISE EXCEPTION 'm31_definition_invalid_status_transition' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_definition_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.items
 FOR EACH ROW WHEN (OLD.module_id='M31' AND OLD.record_type IN('TEMPLATE','RETENTION_CODE'))
 EXECUTE FUNCTION medicuria_operations.m31_definition_immutable();

CREATE FUNCTION medicuria_operations.m31_template_supersession() RETURNS trigger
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
 IF base.status NOT IN('APPROVED','PUBLISHED','RETIRED') THEN
  RAISE EXCEPTION 'm31_template_supersession_target_not_frozen'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_template_supersession BEFORE INSERT ON medicuria_operations.items
 FOR EACH ROW WHEN (NEW.module_id='M31' AND NEW.record_type='TEMPLATE')
 EXECUTE FUNCTION medicuria_operations.m31_template_supersession();
COMMIT;
