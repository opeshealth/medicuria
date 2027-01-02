-- MEDICURIA V014 (M32, additive): two more steps of the privacy office follow the hospital's choice (V013). Both ship 1: another person decides, as before.
--  * disclosure_review_needs_second_person: a request to share a patient's data is approved or refused by another person than the one who asked.
--    Never a choice: nobody approves the sharing of their own record, and the patient's consent is checked again at that moment.
--  * retention_policy_needs_second_person: a keeping period is put in force by another person than the one who wrote it.
-- Erasing a patient's data keeps its second person: it cannot be undone.
-- The rule in force is stamped on the row at the decision; the checks read the stamp. Switching a rule off takes two people (V013).
-- Stored rows are not changed. The earlier service keeps working: it refuses the same person in every case. Undo: db/undo/U014.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Three checks have no name of their own: they are found by what they say.
DO $swap$ DECLARE one text; BEGIN
 SELECT conname INTO STRICT one FROM pg_constraint WHERE conrelid='medicuria_privacy.person_rule_changes'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ 'hold_release_needs_second_person';
 EXECUTE format('ALTER TABLE medicuria_privacy.person_rule_changes DROP CONSTRAINT %I',one);
 SELECT conname INTO STRICT one FROM pg_constraint WHERE conrelid='medicuria_privacy.disclosures'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ 'reviewer_id <> requester_id';
 EXECUTE format('ALTER TABLE medicuria_privacy.disclosures DROP CONSTRAINT %I',one);
 SELECT conname INTO STRICT one FROM pg_constraint WHERE conrelid='medicuria_privacy.retention_policies'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ 'reviewer_id <> creator_id';
 EXECUTE format('ALTER TABLE medicuria_privacy.retention_policies DROP CONSTRAINT %I',one);
END $swap$;
ALTER TABLE medicuria_privacy.person_rule_changes ADD CONSTRAINT m32_rule_key CHECK(setting_key IN ('case_closing_needs_second_person','hold_release_needs_second_person',
 'consent_steps_need_second_person','evidence_issue_needs_second_person','evidence_settings_need_second_person',
 'disclosure_review_needs_second_person','retention_policy_needs_second_person'));
ALTER TABLE medicuria_privacy.disclosures ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_privacy.retention_policies ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
-- A disclosure is decided again when its consent ended, perhaps by the same person, so its stamp follows each decision and not the change of the person.
CREATE FUNCTION medicuria_privacy.disclosure_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.single_person_allowed:=false;
 IF TG_OP='UPDATE' THEN
  NEW.single_person_allowed:=OLD.single_person_allowed;
  IF NEW.status IN ('AUTHORIZED','DENIED') AND NEW.status<>OLD.status THEN
   NEW.single_person_allowed:=medicuria_privacy.person_rule_off(NEW.cell_id,NEW.facility_id,'disclosure_review_needs_second_person');END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_privacy.disclosure_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m32_disclosure_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.disclosures
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.disclosure_person_rule();
CREATE TRIGGER a_m32_retention_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.retention_policies
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_stamp('retention_policy_needs_second_person','reviewer_id','single_person_allowed');
ALTER TABLE medicuria_privacy.disclosures
 ADD CONSTRAINT m32_disclosure_reviewed_by_other CHECK(reviewer_id IS NULL OR reviewer_id<>requester_id OR (single_person_allowed AND reviewer_id<>subject_ref));
ALTER TABLE medicuria_privacy.retention_policies
 ADD CONSTRAINT m32_retention_approved_by_other CHECK(reviewer_id IS NULL OR reviewer_id<>creator_id OR single_person_allowed);
COMMIT;
