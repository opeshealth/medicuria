-- MEDICURIA V1671 (M31, additive): whether a second person approves document templates, the list of how long documents are kept, and the signing settings
-- is the hospital's choice.
--  * Until now the person who wrote one could never approve it: the service asked for templates and keeping periods, V071 and V183 for the other two.
--    Three M31 settings, each shipped 1, as before: template_needs_second_person, retention_needs_second_person, signing_settings_need_second_person.
--    0: the same person may, when they hold the right to approve.
--  * Signing keys, signatures and countersignatures always keep their second person.
--  * The rule in force is stamped on the row when it is decided, always from the setting and never from what the writer sent. For templates and keeping
--    periods the database now asks the question itself too (m31_maker_checker).
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V071, V183 and V1326. Undo: U1671.
BEGIN;
ALTER TABLE medicuria_operations.items ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.items.single_person_allowed IS 'M31 templates and keeping periods only: the hospital let one person write and decide when this was decided';
ALTER TABLE medicuria_operations.document_retention_catalogue ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.document_retention_catalogue.single_person_allowed IS 'M31 retention_needs_second_person was 0 when this was put in use';
ALTER TABLE medicuria_operations.m31_signing_settings_decisions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m31_signing_settings_decisions.single_person_allowed IS 'M31 signing_settings_need_second_person was 0 at the decision';

-- Approve, refuse and withdraw are the three decisions of the service (ModuleCatalog M31); publishing what was approved is not one.
CREATE FUNCTION medicuria_operations.m31_item_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF (OLD.status='DRAFT' AND NEW.status='APPROVED') OR (OLD.status='APPROVED' AND NEW.status='REJECTED') OR (OLD.status='PUBLISHED' AND NEW.status='RETIRED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M31',
   CASE WHEN OLD.record_type='TEMPLATE' THEN 'template_needs_second_person' ELSE 'retention_needs_second_person' END,1)=0;
  IF NEW.last_actor=OLD.created_by AND NOT NEW.single_person_allowed THEN RAISE EXCEPTION 'm31_maker_checker' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $f$;
-- Their names run before the other triggers of the tables (triggers of one kind run in the order of their names).
CREATE TRIGGER a_m31_item_person_new BEFORE INSERT ON medicuria_operations.items
 FOR EACH ROW WHEN (NEW.module_id='M31' AND NEW.record_type IN('TEMPLATE','RETENTION_CODE')) EXECUTE FUNCTION medicuria_operations.m31_item_person_rule();
CREATE TRIGGER a_m31_item_person_rule BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW WHEN (OLD.module_id='M31' AND OLD.record_type IN('TEMPLATE','RETENTION_CODE')) EXECUTE FUNCTION medicuria_operations.m31_item_person_rule();

CREATE FUNCTION medicuria_operations.m31_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 -- Both rows are written at the decision; a later change (a period withdrawn) keeps the stamp.
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M31',TG_ARGV[0],1)=0;
 ELSE NEW.single_person_allowed:=OLD.single_person_allowed; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER a_m31_retention_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.document_retention_catalogue
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_person_rule('retention_needs_second_person');
CREATE TRIGGER a_m31_signing_settings_person_rule BEFORE INSERT ON medicuria_operations.m31_signing_settings_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_person_rule('signing_settings_need_second_person');
REVOKE ALL ON FUNCTION medicuria_operations.m31_item_person_rule(), medicuria_operations.m31_person_rule() FROM PUBLIC;
ALTER TABLE medicuria_operations.document_retention_catalogue DROP CONSTRAINT retention_maker_checker;
ALTER TABLE medicuria_operations.document_retention_catalogue ADD CONSTRAINT retention_maker_checker CHECK(activated_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_operations.m31_signing_settings_decisions DROP CONSTRAINT m31_settings_second_person;
ALTER TABLE medicuria_operations.m31_signing_settings_decisions ADD CONSTRAINT m31_settings_second_person CHECK(decided_by<>proposed_by OR single_person_allowed);
COMMIT;
