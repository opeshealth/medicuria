-- V564 - M30: the second person for clinical content is a setting of the hospital (owner order, 2 January 2027). Additive; apply after V563 and before the
-- service build that uses it. Both ship on, as before.
--   content_second_person  another person than the author approves a medicine of the hospital list or a match of two codes, and puts content in use.
--   package_second_person  the author of a prescribing rule package gives neither of its two reviews. Off: the author may give one of them; the other
--                          still comes from somebody else, because one person never gives both (approvals_one_per_reviewer).
-- The choice is written on the record when it is made and checked there by the database. Whoever switched the second person off gets no use of it for their
-- own records. Unchanged and no setting: the governance review that opens a gated module, and the confirmation of a reviewer's competence.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_content.governance_settings
 ADD COLUMN content_second_person boolean NOT NULL DEFAULT true,
 ADD COLUMN package_second_person boolean NOT NULL DEFAULT true;
CREATE FUNCTION medicuria_content.stamp_single_person() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE s jsonb;
BEGIN
 -- TG_ARGV: the setting, and the column that names the person of the first step.
 IF TG_OP='UPDATE' THEN
  IF NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed THEN
   RAISE EXCEPTION 'm30_immutable_record: the rule for a second person is kept as recorded' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 SELECT to_jsonb(g) INTO s FROM medicuria_content.governance_settings g WHERE g.cell_id=NEW.cell_id AND g.facility_id=NEW.facility_id ORDER BY g.revision DESC LIMIT 1;
 NEW.single_person_allowed:=coalesce((s->>TG_ARGV[0])='false' AND s->>'actor_id' IS DISTINCT FROM to_jsonb(NEW)->>TG_ARGV[1],false);
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION medicuria_content.stamp_single_person() FROM PUBLIC;
ALTER TABLE medicuria_content.formulary_entries ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER formulary_entries_stamp_single_person BEFORE INSERT OR UPDATE ON medicuria_content.formulary_entries FOR EACH ROW EXECUTE FUNCTION medicuria_content.stamp_single_person('content_second_person','author_id');
ALTER TABLE medicuria_content.concept_mappings ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER concept_mappings_stamp_single_person BEFORE INSERT OR UPDATE ON medicuria_content.concept_mappings FOR EACH ROW EXECUTE FUNCTION medicuria_content.stamp_single_person('content_second_person','proposed_by');
ALTER TABLE medicuria_content.code_system_versions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER code_system_versions_stamp_single_person BEFORE INSERT OR UPDATE ON medicuria_content.code_system_versions FOR EACH ROW EXECUTE FUNCTION medicuria_content.stamp_single_person('content_second_person','imported_by');
ALTER TABLE medicuria_content.rule_packages ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER rule_packages_stamp_single_person BEFORE INSERT OR UPDATE ON medicuria_content.rule_packages FOR EACH ROW EXECUTE FUNCTION medicuria_content.stamp_single_person('package_second_person','author_id');
ALTER TABLE medicuria_content.formulary_entries DROP CONSTRAINT formulary_approver_independent,
 ADD CONSTRAINT formulary_approver_independent CHECK(approver_id IS NULL OR approver_id <> author_id OR single_person_allowed);
ALTER TABLE medicuria_content.concept_mappings DROP CONSTRAINT mapping_checker_independent,
 ADD CONSTRAINT mapping_checker_independent CHECK(decided_by IS NULL OR decided_by <> proposed_by OR single_person_allowed);
-- The rule of V001 for an approval, with the choice written on the package.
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
       AND a.definition_hash = NEW.definition_hash AND (a.reviewer_id <> NEW.author_id OR NEW.single_person_allowed)) <> 2
 THEN RAISE EXCEPTION 'm30_approval_incomplete: package needs clinical and policy sign-off' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
-- Who puts content in use was checked by the service only. Going back to content that was in use before stays open to everybody with that right.
CREATE FUNCTION medicuria_content.activation_second_person() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE author uuid; alone boolean;
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_content.activations x WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.subject_type=NEW.subject_type AND x.subject_id=NEW.subject_id) THEN
  RETURN NEW; END IF;
 IF NEW.subject_type='RULE_PACKAGE' THEN SELECT r.author_id,r.single_person_allowed INTO author,alone FROM medicuria_content.rule_packages r WHERE r.id=NEW.subject_id;
 ELSIF NEW.subject_type='FORMULARY' THEN SELECT r.author_id,r.single_person_allowed INTO author,alone FROM medicuria_content.formulary_entries r WHERE r.id=NEW.subject_id;
 ELSE SELECT r.imported_by,r.single_person_allowed INTO author,alone FROM medicuria_content.code_system_versions r WHERE r.id=NEW.subject_id; END IF;
 PERFORM medicuria_content.second_jobs_now(NEW.cell_id,NEW.facility_id);
 IF author=NEW.activated_by AND NOT coalesce(alone,false) THEN
  RAISE EXCEPTION 'm30_second_person: another person than the author puts content in use' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION medicuria_content.activation_second_person() FROM PUBLIC;
CREATE TRIGGER activations_second_person BEFORE INSERT ON medicuria_content.activations FOR EACH ROW EXECUTE FUNCTION medicuria_content.activation_second_person();

-- Switching a second person off takes two people: the first asks, another person sends the same change. Nothing is ever edited or removed here.
CREATE TABLE medicuria_content.second_person_off_requests(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>=0),
 content_second_person boolean NOT NULL,
 package_second_person boolean NOT NULL,
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,revision,content_second_person,package_second_person)
);
CREATE FUNCTION medicuria_content.keep_off_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'a request to switch a second person off is permanent' USING ERRCODE='integrity_constraint_violation'; END $t$;
REVOKE ALL ON FUNCTION medicuria_content.keep_off_request() FROM PUBLIC;
CREATE TRIGGER second_person_off_requests_keep BEFORE UPDATE OR DELETE ON medicuria_content.second_person_off_requests FOR EACH ROW EXECUTE FUNCTION medicuria_content.keep_off_request();
CREATE TRIGGER second_person_off_requests_no_truncate BEFORE TRUNCATE ON medicuria_content.second_person_off_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.keep_off_request();
ALTER TABLE medicuria_content.second_person_off_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.second_person_off_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_content.second_person_off_requests FROM PUBLIC;
CREATE POLICY second_person_off_requests_scope ON medicuria_content.second_person_off_requests FOR ALL TO medicuria_content_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_content.second_person_off_requests TO medicuria_content_runtime;
CREATE FUNCTION medicuria_content.switching_off_needs_two() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE was_content boolean:=true; was_package boolean:=true;
BEGIN
 SELECT g.content_second_person,g.package_second_person INTO was_content,was_package FROM medicuria_content.governance_settings g
  WHERE g.cell_id=NEW.cell_id AND g.facility_id=NEW.facility_id AND g.revision=NEW.revision-1;
 IF ((coalesce(was_content,true) AND NOT NEW.content_second_person) OR (coalesce(was_package,true) AND NOT NEW.package_second_person))
  AND NOT EXISTS(SELECT 1 FROM medicuria_content.second_person_off_requests q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.revision=NEW.revision-1
   AND q.content_second_person=NEW.content_second_person AND q.package_second_person=NEW.package_second_person AND q.requested_by<>NEW.actor_id) THEN
  RAISE EXCEPTION 'm30_setting_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_content.switching_off_needs_two() FROM PUBLIC;
CREATE TRIGGER governance_settings_off_needs_two BEFORE INSERT ON medicuria_content.governance_settings FOR EACH ROW EXECUTE FUNCTION medicuria_content.switching_off_needs_two();
-- Which jobs may be the second person (setting m30: second jobs). No row means BY_RIGHT: everybody who holds the right, as before. A pick only narrows that
-- circle: the right and the other person are still asked. The pick in force is written on the record when it is decided (second_jobs), and the jobs of the
-- person come from the verified sign-in (medicuria.jobs, set by the service for each transaction). One row per change; nothing is edited or removed.
CREATE TABLE medicuria_content.second_job_picks(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,version integer NOT NULL CHECK(version>=1),
 jobs varchar(300) NOT NULL CHECK(jobs ~ '^(BY_RIGHT|JOB_[A-Z0-9_]{2,44})(,(BY_RIGHT|JOB_[A-Z0-9_]{2,44})){0,5}$'),
 changed_by uuid NOT NULL,reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version));
CREATE FUNCTION medicuria_content.keep_second_job_pick() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'a pick of jobs is permanent' USING ERRCODE='integrity_constraint_violation'; END $t$;
CREATE TRIGGER second_job_picks_keep BEFORE UPDATE OR DELETE ON medicuria_content.second_job_picks FOR EACH ROW EXECUTE FUNCTION medicuria_content.keep_second_job_pick();
CREATE TRIGGER second_job_picks_no_truncate BEFORE TRUNCATE ON medicuria_content.second_job_picks FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.keep_second_job_pick();
ALTER TABLE medicuria_content.second_job_picks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.second_job_picks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_content.second_job_picks FROM PUBLIC;
CREATE POLICY second_job_picks_scope ON medicuria_content.second_job_picks FOR ALL TO medicuria_content_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_content.second_job_picks TO medicuria_content_runtime;
-- The pick in force; refuses the decision when the person holds none of its jobs.
CREATE FUNCTION medicuria_content.second_jobs_now(c uuid,f uuid) RETURNS varchar LANGUAGE plpgsql STABLE AS $t$
DECLARE pick varchar:=COALESCE((SELECT p.jobs FROM medicuria_content.second_job_picks p WHERE p.cell_id=c AND p.facility_id=f ORDER BY p.version DESC LIMIT 1),'BY_RIGHT');
BEGIN
 IF NOT string_to_array(pick,',') && (string_to_array(COALESCE(current_setting('medicuria.jobs',true),''),',')||'BY_RIGHT'::text) THEN
  RAISE EXCEPTION 'second_job_required' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN pick;
END $t$;
-- TG_ARGV: the column of the person who decides. Runs after every other trigger of the table (order of the names), so no guard sees the stamp as a change.
CREATE FUNCTION medicuria_content.stamp_second_jobs() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE who text:=to_jsonb(NEW)->>TG_ARGV[0]; was text;
BEGIN
 IF TG_OP='UPDATE' THEN was:=to_jsonb(OLD)->>TG_ARGV[0]; NEW.second_jobs:=OLD.second_jobs; ELSE NEW.second_jobs:='BY_RIGHT'; END IF;
 IF who IS NOT NULL AND who IS DISTINCT FROM was THEN NEW.second_jobs:=medicuria_content.second_jobs_now(NEW.cell_id,NEW.facility_id); END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_content.keep_second_job_pick(),medicuria_content.second_jobs_now(uuid,uuid),medicuria_content.stamp_second_jobs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_content.second_jobs_now(uuid,uuid) TO medicuria_content_runtime;
ALTER TABLE medicuria_content.formulary_entries ADD COLUMN second_jobs varchar(300) NOT NULL DEFAULT 'BY_RIGHT';
CREATE TRIGGER zz_formulary_entries_second_jobs BEFORE INSERT OR UPDATE ON medicuria_content.formulary_entries FOR EACH ROW EXECUTE FUNCTION medicuria_content.stamp_second_jobs('approver_id');
ALTER TABLE medicuria_content.concept_mappings ADD COLUMN second_jobs varchar(300) NOT NULL DEFAULT 'BY_RIGHT';
CREATE TRIGGER zz_concept_mappings_second_jobs BEFORE INSERT OR UPDATE ON medicuria_content.concept_mappings FOR EACH ROW EXECUTE FUNCTION medicuria_content.stamp_second_jobs('decided_by');
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_content_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_content_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
