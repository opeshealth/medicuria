-- MEDICURIA U014 (privacy-core) - takes V014 back. Run by a person, never by the migrator, and only after the earlier privacy-core runs again.
-- It stops when one person did both steps on a row, or when one of the two rules was ever changed: that record is kept.
-- The migrator's list (medicuria_migrator.applied) still names V014 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_privacy.disclosures,medicuria_privacy.retention_policies,medicuria_privacy.person_rule_changes IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_privacy.person_rule_changes WHERE setting_key IN ('disclosure_review_needs_second_person','retention_policy_needs_second_person'))
  THEN RAISE EXCEPTION 'a rule was changed: keep V014';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_privacy.disclosures WHERE reviewer_id=requester_id) OR EXISTS(SELECT 1 FROM medicuria_privacy.retention_policies WHERE reviewer_id=creator_id)
  THEN RAISE EXCEPTION 'one person did both steps: keep V014';END IF;
END $u$;
DROP TRIGGER a_m32_disclosure_person_rule ON medicuria_privacy.disclosures;
DROP TRIGGER a_m32_retention_person_rule ON medicuria_privacy.retention_policies;
DROP FUNCTION medicuria_privacy.disclosure_person_rule();
ALTER TABLE medicuria_privacy.disclosures DROP CONSTRAINT m32_disclosure_reviewed_by_other,ADD CHECK(reviewer_id IS NULL OR reviewer_id<>requester_id),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_privacy.retention_policies DROP CONSTRAINT m32_retention_approved_by_other,ADD CHECK(reviewer_id IS NULL OR reviewer_id<>creator_id),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_privacy.person_rule_changes DROP CONSTRAINT m32_rule_key,ADD CHECK(setting_key IN ('case_closing_needs_second_person','hold_release_needs_second_person',
 'consent_steps_need_second_person','evidence_issue_needs_second_person','evidence_settings_need_second_person'));
COMMIT;
