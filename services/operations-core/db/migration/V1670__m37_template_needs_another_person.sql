-- MEDICURIA V1670 (M37, additive): the database too refuses a message text put in use by the person who wrote it. Until now only the service asked.
--  * activated_by says who put a version in use. Versions already in use keep it empty: nobody wrote it down.
--  * A version goes into use only with that name, and never the author's. A version written directly in use by the service is refused, except the
--    neutral text "you have a new message" (staff-message), which the service writes itself when a hospital has none. The installation still loads its texts.
-- The earlier service does not write the name, so between this migration and the new service a text cannot be put in use; everything else works. Undo: U1670.
BEGIN;
ALTER TABLE medicuria_operations.notification_templates ADD COLUMN activated_by uuid;
COMMENT ON COLUMN medicuria_operations.notification_templates.activated_by IS 'Who put this version in use; empty for versions in use before V1670 and texts loaded at installation';
CREATE FUNCTION medicuria_operations.notification_template_other_person() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.created_by IS DISTINCT FROM (CASE WHEN TG_OP='UPDATE' THEN OLD.created_by ELSE NEW.created_by END) THEN
  RAISE EXCEPTION 'the author of a message text is never changed' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.active AND NEW.template_ref<>'staff-message' AND current_user='medicuria_operations_runtime' THEN
   RAISE EXCEPTION 'maker_checker_required' USING ERRCODE='23514'; END IF;
 ELSIF NEW.active AND NOT OLD.active AND (NEW.activated_by IS NULL OR NEW.activated_by=NEW.created_by) THEN
  RAISE EXCEPTION 'maker_checker_required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.notification_template_other_person() FROM PUBLIC;
CREATE TRIGGER notification_template_other_person BEFORE INSERT OR UPDATE ON medicuria_operations.notification_templates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.notification_template_other_person();
COMMIT;
