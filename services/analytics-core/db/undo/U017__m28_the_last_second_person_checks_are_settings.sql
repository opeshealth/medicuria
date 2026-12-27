-- MEDICURIA U017 (analytics-core) - takes V017 back. Run by a person, never by the migrator, before U016, and only after the earlier analytics-core runs again.
-- It stops when one person did both steps on a row, or when a proposal to switch a rule off was ever made: that record is kept.
-- Afterwards these four steps always need another person. A saved value of the four settings stays unused. Lost: the stamps; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V017 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_analytics.sources,medicuria_analytics.report_definitions,medicuria_analytics.suppression_policies,medicuria_analytics.stat_manual_entries,
 medicuria_analytics.facility_setting_proposals IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_analytics.sources WHERE verified_by=registered_by) OR EXISTS(SELECT 1 FROM medicuria_analytics.report_definitions WHERE approved_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_analytics.suppression_policies WHERE approved_by=created_by) OR EXISTS(SELECT 1 FROM medicuria_analytics.stat_manual_entries WHERE reviewed_by=entered_by)
  THEN RAISE EXCEPTION 'one person did both steps: keep V017'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_analytics.facility_setting_proposals) THEN RAISE EXCEPTION 'changes of settings were proposed: keep V017'; END IF;
END $u$;
DROP TRIGGER facility_settings_switch_off ON medicuria_analytics.facility_settings;
DROP FUNCTION medicuria_analytics.facility_settings_switch_off_rule();
DROP TABLE medicuria_analytics.facility_setting_proposals;
DROP FUNCTION medicuria_analytics.protect_setting_proposals();
DROP TRIGGER a_sources_person_rule ON medicuria_analytics.sources;
ALTER TABLE medicuria_analytics.sources DROP CONSTRAINT source_verifier_independent;
ALTER TABLE medicuria_analytics.sources ADD CONSTRAINT source_verifier_independent CHECK(verified_by IS NULL OR verified_by<>registered_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_report_definitions_person_rule ON medicuria_analytics.report_definitions;
ALTER TABLE medicuria_analytics.report_definitions DROP CONSTRAINT report_approver_independent;
ALTER TABLE medicuria_analytics.report_definitions ADD CONSTRAINT report_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_suppression_policies_person_rule ON medicuria_analytics.suppression_policies;
ALTER TABLE medicuria_analytics.suppression_policies DROP CONSTRAINT policy_approver_independent;
ALTER TABLE medicuria_analytics.suppression_policies ADD CONSTRAINT policy_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_stat_manual_entries_person_rule ON medicuria_analytics.stat_manual_entries;
ALTER TABLE medicuria_analytics.stat_manual_entries DROP CONSTRAINT stat_manual_reviewer_independent;
ALTER TABLE medicuria_analytics.stat_manual_entries ADD CONSTRAINT stat_manual_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>entered_by),DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_analytics.decider_rule();
-- The guard as V011 wrote it.
CREATE OR REPLACE FUNCTION medicuria_analytics.protect_stat_manual_entry() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'm28_immutable_record: register totals are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'ENTERED' OR NEW.status NOT IN('REVIEWED','REJECTED')
    OR to_jsonb(NEW)-'status'-'reviewed_by'-'reviewed_at'-'review_note' IS DISTINCT FROM to_jsonb(OLD)-'status'-'reviewed_by'-'reviewed_at'-'review_note'
 THEN RAISE EXCEPTION 'm28_immutable_record: a register total changes only by its one review' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
COMMIT;
