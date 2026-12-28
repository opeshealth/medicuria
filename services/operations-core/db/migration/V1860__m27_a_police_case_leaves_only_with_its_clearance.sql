-- MEDICURIA V1860 (M27, additive): a body reported to the police leaves only with the clearance.
--  * The register notes that the police were told (police_notified_at, V940) and the release has a box for the police or court clearance (fields.policeClearance),
--    but nothing compared the two: a police case could leave with the box empty. The older mortuary case has asked for the clearance since V005.
--  * Checked when a release is written, when it is authorised, when a handover is written and when it is signed: the police may be told in between.
--    The body's row is read with a share lock, so that a police notice saved at the same moment is seen.
--  * What was asked for never changes (V940): a release without the clearance is refused, and asked for again with it.
-- Stored rows are not changed. The earlier service keeps working, except that it can no longer release a police case without the clearance.
-- Undo: undo/U1860__m27_a_police_case_leaves_only_with_its_clearance.sql
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION medicuria_operations.mortuary_register_police_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE body uuid; clearance text; told timestamptz;
BEGIN
 IF NEW.kind='RELEASE' AND (TG_OP='INSERT' OR (NEW.status='OK' AND OLD.status<>'OK')) THEN
  body:=NEW.intake_record_id; clearance:=NEW.fields->>'policeClearance';
 ELSIF NEW.kind='HANDOVER' AND (TG_OP='INSERT' OR (NEW.status='DONE' AND OLD.status<>'DONE')) THEN
  SELECT r.intake_record_id,r.fields->>'policeClearance' INTO body,clearance FROM medicuria_operations.mortuary_register_records r
   WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.record_id=NEW.release_record_id;
 ELSE RETURN NEW;
 END IF;
 IF body IS NOT NULL AND btrim(COALESCE(clearance,''))='' THEN
  SELECT i.police_notified_at INTO told FROM medicuria_operations.mortuary_register_records i
   WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.record_id=body FOR SHARE;
  IF told IS NOT NULL THEN RAISE EXCEPTION 'mortuary_police_clearance_required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_police_rule() FROM PUBLIC;
CREATE TRIGGER mortuary_register_police_rule BEFORE INSERT OR UPDATE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_police_rule();
COMMIT;
