-- MEDICURIA V1425 (M27, additive): the right body leaves the mortuary.
--  * Identification keeps who the body is and what proves it (identified_name, identity_evidence). The drawn form's own values never change (V940),
--    so a body received without a name had none afterwards either. Written once, only when the body becomes identified.
--  * A release names one body received here (the V941 link) and that body is identified. A body nobody could identify leaves by its own route: the
--    release carries unidentifiedReason. Checked when a release is written and again when it is authorised. Stored rows are not changed: a release
--    asked for earlier without a body cannot be authorised; it is refused and asked for again.
-- The earlier service keeps working, except that it can no longer save or authorise a release without a body.
-- Undo: services/operations-core/db/undo/U1425.
BEGIN;
ALTER TABLE medicuria_operations.mortuary_register_records
 ADD COLUMN identified_name varchar(300) CHECK(identified_name IS NULL OR length(btrim(identified_name))>=2),
 ADD COLUMN identity_evidence varchar(300) CHECK(identity_evidence IS NULL OR length(btrim(identity_evidence))>=3),
 ADD CONSTRAINT mortuary_register_identity_kept CHECK((identified_name IS NULL)=(identity_evidence IS NULL)
  AND (identified_name IS NULL OR (kind='INTAKE' AND identification='IDENTIFIED')));

CREATE FUNCTION medicuria_operations.mortuary_register_identity_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE body record;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.identified_name IS NOT NULL THEN RAISE EXCEPTION 'mortuary_register_identity_fixed' USING ERRCODE='23514'; END IF;
 ELSIF ROW(NEW.identified_name,NEW.identity_evidence) IS DISTINCT FROM ROW(OLD.identified_name,OLD.identity_evidence)
   AND (OLD.identified_name IS NOT NULL OR OLD.identification IS DISTINCT FROM 'UNIDENTIFIED') THEN
  RAISE EXCEPTION 'mortuary_register_identity_fixed' USING ERRCODE='23514';
 END IF;
 IF NEW.kind='RELEASE' AND (TG_OP='INSERT' OR (NEW.status='OK' AND OLD.status<>'OK')) THEN
  SELECT status,identification INTO body FROM medicuria_operations.mortuary_register_records
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND record_id=NEW.intake_record_id AND kind='INTAKE';
  IF NOT FOUND OR body.status<>'DONE' THEN RAISE EXCEPTION 'mortuary_body_not_matched' USING ERRCODE='23514'; END IF;
  IF body.identification<>'IDENTIFIED' AND length(btrim(COALESCE(NEW.fields->>'unidentifiedReason','')))<3 THEN
   RAISE EXCEPTION 'mortuary_identity_required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_identity_rule() FROM PUBLIC;
CREATE TRIGGER mortuary_register_identity_rule BEFORE INSERT OR UPDATE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_identity_rule();
COMMIT;
