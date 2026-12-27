-- M32: where the privacy office asks for a second person becomes the hospital's choice. Five settings, each ships 1 (another person decides, as before):
--  * case_closing_needs_second_person: a patient's request (see, correct, object, limit, copy) is answered by another person than the one who opened it.
--    Never a choice: a COMPLAINT or an INCIDENT may be about the person who opened it or about the access they used, so another person always closes it,
--    and nobody closes a case about themselves.
--  * hold_release_needs_second_person: a legal hold is ended by another person than the one who placed it.
--  * consent_steps_need_second_person: a consent taken outside the desk is verified and activated by people other than the one who recorded it.
--  * evidence_issue_needs_second_person: a proof for somebody outside is issued by another person than the one who asked for it.
--  * evidence_settings_need_second_person: the rules for issuing such proofs are approved by another person than the one who proposed them.
-- Not a choice, and untouched: consent is enforced, emergency access is reviewed afterwards, disclosures, keeping periods and erasure keep their second person.
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the checks read the stamp.
-- Switching a rule off takes a reason and a second person, here as in the service; switching it on takes one person.
-- Stored rows are not changed. The earlier service keeps working: it refuses the same person in every case. The issuer login is given its reading of the
-- rules by db/runtime-authority/R004. Undo: db/undo/U013.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_privacy.person_rule_changes(
 change_id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key IN ('case_closing_needs_second_person','hold_release_needs_second_person',
  'consent_steps_need_second_person','evidence_issue_needs_second_person','evidence_settings_need_second_person')),
 value smallint NOT NULL CHECK(value IN (0,1)),
 base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 asked_by uuid NOT NULL,asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state varchar(8) NOT NULL DEFAULT 'ASKED' CHECK(state IN ('ASKED','IN_FORCE','REFUSED')),
 version bigint,decided_by uuid,decided_at timestamptz,decision_note varchar(300),
 CONSTRAINT m32_rule_decided CHECK((state='ASKED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT m32_rule_version CHECK((state='IN_FORCE')=(version IS NOT NULL) AND (version IS NULL OR version=base_version+1)),
 CONSTRAINT m32_rule_off_by_two CHECK(decided_by IS NULL OR decided_by<>asked_by OR (value=1 AND state='IN_FORCE')),
 UNIQUE(cell_id,facility_id,setting_key,version)
);
CREATE UNIQUE INDEX m32_one_open_rule_change ON medicuria_privacy.person_rule_changes(cell_id,facility_id,setting_key) WHERE state='ASKED';
CREATE FUNCTION medicuria_privacy.person_rule_change_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decision text[]:=ARRAY['state','version','decided_by','decided_at','decision_note'];
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state='REFUSED' OR (NEW.state='IN_FORCE' AND NEW.value<>1) THEN RAISE EXCEPTION 'privacy_rule_off_needs_second_person' USING ERRCODE='23514';END IF;
 ELSIF TG_OP<>'UPDATE' OR OLD.state<>'ASKED' OR to_jsonb(NEW)-decision IS DISTINCT FROM to_jsonb(OLD)-decision THEN
  RAISE EXCEPTION 'privacy_rule_change_immutable' USING ERRCODE='23514';
 END IF;
 -- A change counts only on the version it was asked for.
 IF NEW.state='IN_FORCE' AND NEW.base_version<>(SELECT coalesce(max(c.version),0) FROM medicuria_privacy.person_rule_changes c
   WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.setting_key=NEW.setting_key AND c.change_id<>NEW.change_id) THEN
  RAISE EXCEPTION 'privacy_rule_change_stale' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_rule_change_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_privacy.person_rule_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_change_guard();
CREATE TRIGGER m32_rule_change_no_truncate BEFORE TRUNCATE ON medicuria_privacy.person_rule_changes
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_privacy.person_rule_change_guard();
ALTER TABLE medicuria_privacy.person_rule_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_privacy.person_rule_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_privacy.person_rule_changes FROM PUBLIC;
CREATE POLICY cell_facility_boundary ON medicuria_privacy.person_rule_changes TO medicuria_privacy_runtime
 USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_privacy.person_rule_changes TO medicuria_privacy_runtime;
GRANT UPDATE(state,version,decided_by,decided_at,decision_note) ON medicuria_privacy.person_rule_changes TO medicuria_privacy_runtime;

-- True when the hospital lets one person do both steps of this rule. Nothing saved means the shipped rule: another person.
CREATE FUNCTION medicuria_privacy.person_rule_off(cell uuid,facility uuid,rule text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT coalesce((SELECT c.value=0 FROM medicuria_privacy.person_rule_changes c
  WHERE c.cell_id=cell AND c.facility_id=facility AND c.setting_key=rule AND c.state='IN_FORCE' ORDER BY c.version DESC LIMIT 1),false)
$f$;

-- The stamp. Arguments: the rule, the column of the person who decides, the column of the stamp. Runs before the guards of the tables (order of the names).
CREATE FUNCTION medicuria_privacy.person_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE n jsonb:=to_jsonb(NEW); stamp boolean:=false;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF n->>TG_ARGV[1] IS NOT DISTINCT FROM to_jsonb(OLD)->>TG_ARGV[1] THEN stamp:=(to_jsonb(OLD)->>TG_ARGV[2])::boolean;
  ELSE stamp:=medicuria_privacy.person_rule_off(NEW.cell_id,NEW.facility_id,TG_ARGV[0]);END IF;
 END IF;
 RETURN jsonb_populate_record(NEW,jsonb_build_object(TG_ARGV[2],stamp));
END $f$;

ALTER TABLE medicuria_privacy.privacy_cases ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_privacy.legal_holds ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
-- Two stamps on a consent: the hospital may change its choice between the two steps.
ALTER TABLE medicuria_privacy.directives ADD COLUMN verified_alone_allowed boolean NOT NULL DEFAULT false,ADD COLUMN activated_alone_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_privacy.evidence_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_privacy.evidence_settings ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m32_case_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.privacy_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_stamp('case_closing_needs_second_person','closed_by','single_person_allowed');
CREATE TRIGGER a_m32_hold_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.legal_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_stamp('hold_release_needs_second_person','released_by','single_person_allowed');
CREATE TRIGGER a_m32_verify_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.directives
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_stamp('consent_steps_need_second_person','verified_by','verified_alone_allowed');
CREATE TRIGGER a_m32_activate_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.directives
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_stamp('consent_steps_need_second_person','activated_by','activated_alone_allowed');
CREATE TRIGGER a_m32_evidence_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.evidence_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_stamp('evidence_issue_needs_second_person','decided_by','single_person_allowed');
CREATE TRIGGER a_m32_evidence_setting_person_rule BEFORE INSERT OR UPDATE ON medicuria_privacy.evidence_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.person_rule_stamp('evidence_settings_need_second_person','decided_by','single_person_allowed');

-- Two of the checks have no name of their own: they are found by what they say.
DO $swap$ DECLARE one text; BEGIN
 SELECT conname INTO STRICT one FROM pg_constraint WHERE conrelid='medicuria_privacy.privacy_cases'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ 'closed_by <> opened_by';
 EXECUTE format('ALTER TABLE medicuria_privacy.privacy_cases DROP CONSTRAINT %I',one);
 SELECT conname INTO STRICT one FROM pg_constraint WHERE conrelid='medicuria_privacy.legal_holds'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ 'released_by <> placed_by';
 EXECUTE format('ALTER TABLE medicuria_privacy.legal_holds DROP CONSTRAINT %I',one);
END $swap$;
ALTER TABLE medicuria_privacy.privacy_cases
 ADD CONSTRAINT m32_case_closed_by_other CHECK(closed_by IS NULL OR closed_by<>opened_by OR (single_person_allowed AND category NOT IN ('COMPLAINT','INCIDENT'))),
 ADD CONSTRAINT m32_case_not_about_self CHECK(closed_by IS NULL OR closed_by<>subject_ref) NOT VALID;
ALTER TABLE medicuria_privacy.legal_holds
 ADD CONSTRAINT m32_hold_released_by_other CHECK(released_by IS NULL OR released_by<>placed_by OR single_person_allowed);
ALTER TABLE medicuria_privacy.directives DROP CONSTRAINT m32_verifier_is_other,DROP CONSTRAINT m32_activator_is_other;
ALTER TABLE medicuria_privacy.directives
 ADD CONSTRAINT m32_verifier_is_other CHECK(approval_mode='AT_DESK' OR verified_by IS NULL OR verified_by<>creator_id OR verified_alone_allowed),
 ADD CONSTRAINT m32_activator_is_other CHECK(approval_mode='AT_DESK' OR activated_by IS NULL OR (activated_by<>verified_by AND activated_by<>creator_id) OR activated_alone_allowed);
ALTER TABLE medicuria_privacy.evidence_requests DROP CONSTRAINT m32_evidence_no_self_issue;
ALTER TABLE medicuria_privacy.evidence_requests ADD CONSTRAINT m32_evidence_no_self_issue CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_privacy.evidence_settings DROP CONSTRAINT m32_setting_four_eyes;
ALTER TABLE medicuria_privacy.evidence_settings ADD CONSTRAINT m32_setting_four_eyes CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);

-- The three functions of V006 with the stamp and the rule.
CREATE OR REPLACE FUNCTION medicuria_privacy.evidence_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decision text[] := ARRAY['state','decided_by','decision_command','decided_at','decision_reason','proof_id','signature_key_id','signature','single_person_allowed'];
DECLARE revocation text[] := ARRAY['state','revoked_by','revoke_command','revoked_at','revocation_reason'];
BEGIN
 IF TG_OP<>'UPDATE' OR NOT(
  (OLD.state='PENDING' AND NEW.state IN('ISSUED','REJECTED') AND (to_jsonb(NEW)-decision)=(to_jsonb(OLD)-decision))
  OR (OLD.state='ISSUED' AND NEW.state='REVOKED' AND (to_jsonb(NEW)-revocation)=(to_jsonb(OLD)-revocation))) THEN
  RAISE EXCEPTION 'm32_evidence_request_immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION medicuria_privacy.evidence_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decision text[] := ARRAY['state','decided_by','decide_command','decided_at','single_person_allowed'];
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.state<>'PROPOSED' OR NEW.state NOT IN('APPROVED','REJECTED')
  OR (to_jsonb(NEW)-decision)<>(to_jsonb(OLD)-decision) THEN
  RAISE EXCEPTION 'm32_evidence_setting_immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION medicuria_privacy.proof_requires_issuance() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r medicuria_privacy.evidence_requests%ROWTYPE;
BEGIN
 IF current_user<>'medicuria_privacy_evidence_issuer' THEN RETURN NEW; END IF;
 SELECT * INTO r FROM medicuria_privacy.evidence_requests
  WHERE request_id=NULLIF(current_setting('medicuria.evidence_request',true),'')::uuid
   AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id FOR UPDATE;
 IF NOT FOUND OR r.state<>'PENDING'
  OR (r.requested_by=NEW.approved_by AND NOT medicuria_privacy.person_rule_off(NEW.cell_id,NEW.facility_id,'evidence_issue_needs_second_person'))
  OR jsonb_populate_record(NEW,r.claim) IS DISTINCT FROM NEW THEN
  RAISE EXCEPTION 'm32_evidence_requires_independent_request' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_privacy.person_rule_change_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.person_rule_stamp() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.person_rule_off(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_privacy.person_rule_off(uuid,uuid,text) TO medicuria_privacy_runtime;
-- Where the M39 cell write fence (V005) is installed, cover the new table too.
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_privacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_privacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
