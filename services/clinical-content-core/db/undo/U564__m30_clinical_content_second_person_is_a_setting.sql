-- Undo of V564, by a person, after the earlier content service runs again. It stops when the hospital switched a second person off or one person decided
-- alone: that must not be lost.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_content.governance_settings WHERE NOT content_second_person OR NOT package_second_person)
  OR EXISTS(SELECT 1 FROM medicuria_content.formulary_entries WHERE single_person_allowed)
  OR EXISTS(SELECT 1 FROM medicuria_content.concept_mappings WHERE single_person_allowed)
  OR EXISTS(SELECT 1 FROM medicuria_content.code_system_versions WHERE single_person_allowed)
  OR EXISTS(SELECT 1 FROM medicuria_content.rule_packages WHERE single_person_allowed)
 THEN RAISE EXCEPTION 'the hospital used this setting: keep V564'; END IF;
END $u$;
DO $p$ BEGIN IF EXISTS(SELECT 1 FROM medicuria_content.second_job_picks) THEN RAISE EXCEPTION 'the hospital picked jobs: keep V564'; END IF; END $p$;
DROP TRIGGER zz_formulary_entries_second_jobs ON medicuria_content.formulary_entries;
ALTER TABLE medicuria_content.formulary_entries DROP COLUMN second_jobs;
DROP TRIGGER zz_concept_mappings_second_jobs ON medicuria_content.concept_mappings;
ALTER TABLE medicuria_content.concept_mappings DROP COLUMN second_jobs;
DROP FUNCTION medicuria_content.stamp_second_jobs();
DROP TRIGGER governance_settings_off_needs_two ON medicuria_content.governance_settings;
DROP FUNCTION medicuria_content.switching_off_needs_two();
DROP TABLE medicuria_content.second_person_off_requests;
DROP FUNCTION medicuria_content.keep_off_request();
DROP TRIGGER activations_second_person ON medicuria_content.activations;
DROP FUNCTION medicuria_content.activation_second_person();
CREATE OR REPLACE FUNCTION medicuria_content.protect_package() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP = 'DELETE' THEN
  RAISE EXCEPTION 'm30_immutable_record: rule packages are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status <> 'DRAFT' AND (NEW.definition IS DISTINCT FROM OLD.definition OR NEW.definition_hash IS DISTINCT FROM OLD.definition_hash
    OR NEW.package_key IS DISTINCT FROM OLD.package_key OR NEW.version_no IS DISTINCT FROM OLD.version_no
    OR NEW.effective_from IS DISTINCT FROM OLD.effective_from OR NEW.effective_to IS DISTINCT FROM OLD.effective_to
    OR NEW.depends_on IS DISTINCT FROM OLD.depends_on OR NEW.author_id IS DISTINCT FROM OLD.author_id
    OR NEW.source_attribution IS DISTINCT FROM OLD.source_attribution)
 THEN RAISE EXCEPTION 'm30_immutable_record: package content is immutable after draft' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'DRAFT' AND NEW.status IN ('VALIDATED','VALIDATION_FAILED'))
    OR (OLD.status = 'VALIDATED' AND NEW.status = 'IN_REVIEW')
    OR (OLD.status = 'IN_REVIEW' AND NEW.status IN ('APPROVED','REJECTED','REVOKED'))
    OR (OLD.status = 'APPROVED' AND NEW.status IN ('REVOKED','RETIRED')))
 THEN RAISE EXCEPTION 'm30_invalid_transition: package % -> %', OLD.status, NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 -- approval is only reachable with live clinical AND policy sign-offs from two different, non-author reviewers
 IF NEW.status = 'APPROVED' AND OLD.status <> 'APPROVED' AND (
    SELECT count(DISTINCT a.role) FROM medicuria_content.approvals a
     WHERE a.package_id = NEW.id AND a.decision = 'APPROVE' AND a.revoked_at IS NULL
       AND a.definition_hash = NEW.definition_hash AND a.reviewer_id <> NEW.author_id) <> 2
 THEN RAISE EXCEPTION 'm30_approval_incomplete: package needs clinical and policy sign-off' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
ALTER TABLE medicuria_content.formulary_entries DROP CONSTRAINT formulary_approver_independent, ADD CONSTRAINT formulary_approver_independent CHECK(approver_id IS NULL OR approver_id <> author_id);
ALTER TABLE medicuria_content.concept_mappings DROP CONSTRAINT mapping_checker_independent, ADD CONSTRAINT mapping_checker_independent CHECK(decided_by IS NULL OR decided_by <> proposed_by);
DROP TRIGGER formulary_entries_stamp_single_person ON medicuria_content.formulary_entries;
ALTER TABLE medicuria_content.formulary_entries DROP COLUMN single_person_allowed;
DROP TRIGGER concept_mappings_stamp_single_person ON medicuria_content.concept_mappings;
ALTER TABLE medicuria_content.concept_mappings DROP COLUMN single_person_allowed;
DROP TRIGGER code_system_versions_stamp_single_person ON medicuria_content.code_system_versions;
ALTER TABLE medicuria_content.code_system_versions DROP COLUMN single_person_allowed;
DROP TRIGGER rule_packages_stamp_single_person ON medicuria_content.rule_packages;
ALTER TABLE medicuria_content.rule_packages DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_content.stamp_single_person();
ALTER TABLE medicuria_content.governance_settings DROP COLUMN content_second_person, DROP COLUMN package_second_person;
DROP FUNCTION medicuria_content.second_jobs_now(uuid,uuid);
DROP TABLE medicuria_content.second_job_picks;
DROP FUNCTION medicuria_content.keep_second_job_pick();
COMMIT;
