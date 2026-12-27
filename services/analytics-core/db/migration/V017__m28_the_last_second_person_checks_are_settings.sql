-- MEDICURIA V017 (M28, additive): four more steps of the statistics ask for a second person only where the hospital wants it. Each ships 1, as before:
--  * source_needs_second_person: a source of data is approved by another person than the one who registered it (V001).
--  * report_definition_needs_second_person: how a report is made up (V001).
--  * suppression_policy_needs_second_person: the smallest group that may be shown, which keeps a patient from being recognised (V006).
--  * paper_total_needs_second_person: a total copied from a paper register (V011).
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- Switching off any rule of this service that asks for a second person now takes a reason and a second person: the change waits in
-- facility_setting_proposals, and PostgreSQL refuses the value 0 without that approval. This also covers the three rules of V016. Switching on needs one person.
-- Stored rows are not changed. The earlier service keeps working, except that it can no longer switch such a rule off. Undo: db/undo/U017.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_analytics.facility_setting_proposals(
 proposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '^[a-z][a-z0-9_]{2,59}$'),
 value jsonb NOT NULL CHECK(jsonb_typeof(value)='number'),
 base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(12) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REJECTED')),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 CONSTRAINT setting_proposal_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CONSTRAINT setting_proposal_decided CHECK((status='PROPOSED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL))
);
CREATE UNIQUE INDEX facility_setting_one_open_proposal ON medicuria_analytics.facility_setting_proposals(cell_id,facility_id,setting_key) WHERE status='PROPOSED';
CREATE FUNCTION medicuria_analytics.protect_setting_proposals() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE decision text[]:=ARRAY['status','decided_by','decided_at','decision_note'];
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.status<>'PROPOSED' OR to_jsonb(NEW)-decision IS DISTINCT FROM to_jsonb(OLD)-decision THEN
  RAISE EXCEPTION 'only an open proposal may be decided, once' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_setting_proposals_protect BEFORE UPDATE OR DELETE ON medicuria_analytics.facility_setting_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_setting_proposals();
CREATE TRIGGER facility_setting_proposals_no_truncate BEFORE TRUNCATE ON medicuria_analytics.facility_setting_proposals FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.protect_setting_proposals();
ALTER TABLE medicuria_analytics.facility_setting_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics.facility_setting_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_analytics.facility_setting_proposals FROM PUBLIC;
CREATE POLICY facility_settings_scope ON medicuria_analytics.facility_setting_proposals FOR ALL TO medicuria_analytics_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_analytics.facility_setting_proposals TO medicuria_analytics_runtime;

-- A key that ends with "second_person" asks with 1. The service always names its hospital for the transaction; the deployment does not, and is not held by this rule.
CREATE FUNCTION medicuria_analytics.facility_settings_switch_off_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE base bigint:=0;
BEGIN
 IF NULLIF(current_setting('medicuria.cell',true),'') IS NULL OR NEW.setting_key NOT LIKE '%second\_person' OR NEW.value='1'::jsonb THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.value<>'1'::jsonb THEN RETURN NEW; END IF;
  base:=OLD.version;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_analytics.facility_setting_proposals p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
   AND p.setting_key=NEW.setting_key AND p.base_version=base AND p.value=NEW.value AND p.status='APPROVED' AND p.decided_by=NEW.updated_by) THEN
  RAISE EXCEPTION 'switch_off_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER facility_settings_switch_off BEFORE INSERT OR UPDATE ON medicuria_analytics.facility_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.facility_settings_switch_off_rule();

-- The stamp for tables whose second person is not called approved_by. Arguments: the setting and the column of the person who decides.
CREATE FUNCTION medicuria_analytics.decider_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE needed numeric;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF to_jsonb(NEW)->>TG_ARGV[1] IS DISTINCT FROM to_jsonb(OLD)->>TG_ARGV[1] THEN
  SELECT CASE WHEN jsonb_typeof(s.value)='number' THEN (s.value #>> '{}')::numeric END INTO needed FROM medicuria_analytics.facility_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.setting_key=TG_ARGV[0];
  NEW.single_person_allowed:=COALESCE(needed,1)=0 AND to_jsonb(NEW)->>TG_ARGV[1] IS NOT NULL;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_analytics.protect_setting_proposals(),medicuria_analytics.facility_settings_switch_off_rule(),medicuria_analytics.decider_rule() FROM PUBLIC;

-- The names of the four triggers run before the guards of the tables (triggers of one kind run in the order of their names).
ALTER TABLE medicuria_analytics.sources ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_analytics.sources.single_person_allowed IS 'M28 source_needs_second_person was 0 when this source was decided';
CREATE TRIGGER a_sources_person_rule BEFORE INSERT OR UPDATE ON medicuria_analytics.sources
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.decider_rule('source_needs_second_person','verified_by');
ALTER TABLE medicuria_analytics.sources DROP CONSTRAINT source_verifier_independent;
ALTER TABLE medicuria_analytics.sources ADD CONSTRAINT source_verifier_independent CHECK(verified_by IS NULL OR verified_by<>registered_by OR single_person_allowed);

ALTER TABLE medicuria_analytics.report_definitions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_analytics.report_definitions.single_person_allowed IS 'M28 report_definition_needs_second_person was 0 when this layout was decided';
CREATE TRIGGER a_report_definitions_person_rule BEFORE INSERT OR UPDATE ON medicuria_analytics.report_definitions
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.decider_rule('report_definition_needs_second_person','approved_by');
ALTER TABLE medicuria_analytics.report_definitions DROP CONSTRAINT report_approver_independent;
ALTER TABLE medicuria_analytics.report_definitions ADD CONSTRAINT report_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);

ALTER TABLE medicuria_analytics.suppression_policies ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_analytics.suppression_policies.single_person_allowed IS 'M28 suppression_policy_needs_second_person was 0 when this policy was decided';
CREATE TRIGGER a_suppression_policies_person_rule BEFORE INSERT OR UPDATE ON medicuria_analytics.suppression_policies
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.decider_rule('suppression_policy_needs_second_person','approved_by');
ALTER TABLE medicuria_analytics.suppression_policies DROP CONSTRAINT policy_approver_independent;
ALTER TABLE medicuria_analytics.suppression_policies ADD CONSTRAINT policy_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);

ALTER TABLE medicuria_analytics.stat_manual_entries ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_analytics.stat_manual_entries.single_person_allowed IS 'M28 paper_total_needs_second_person was 0 when this total was reviewed';
CREATE TRIGGER a_stat_manual_entries_person_rule BEFORE INSERT OR UPDATE ON medicuria_analytics.stat_manual_entries
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.decider_rule('paper_total_needs_second_person','reviewed_by');
ALTER TABLE medicuria_analytics.stat_manual_entries DROP CONSTRAINT stat_manual_reviewer_independent;
ALTER TABLE medicuria_analytics.stat_manual_entries ADD CONSTRAINT stat_manual_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>entered_by OR single_person_allowed);
-- The guard of V011 with the stamp.
CREATE OR REPLACE FUNCTION medicuria_analytics.protect_stat_manual_entry() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'm28_immutable_record: register totals are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'ENTERED' OR NEW.status NOT IN('REVIEWED','REJECTED')
    OR to_jsonb(NEW)-'status'-'reviewed_by'-'reviewed_at'-'review_note'-'single_person_allowed' IS DISTINCT FROM to_jsonb(OLD)-'status'-'reviewed_by'-'reviewed_at'-'review_note'-'single_person_allowed'
 THEN RAISE EXCEPTION 'm28_immutable_record: a register total changes only by its one review' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
-- The M39 cell write fence covers the new table as well.
SELECT medicuria_analytics_fence.m39_attach_cell_write_fence();
COMMIT;
