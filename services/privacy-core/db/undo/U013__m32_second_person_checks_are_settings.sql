-- MEDICURIA U013 (privacy-core) - takes V013 and R004 back. Run by a person, never by the migrator, and only after the earlier privacy-core runs again.
-- It stops when one person did both steps on a row, or when a rule was ever changed: that record is kept. Afterwards every step needs another person.
-- The migrator's list (medicuria_migrator.applied) still names V013 and R004 afterwards: remove those lines by hand, or it will not apply them again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_privacy.privacy_cases,medicuria_privacy.legal_holds,medicuria_privacy.directives,medicuria_privacy.evidence_requests,
 medicuria_privacy.evidence_settings,medicuria_privacy.person_rule_changes IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_privacy.person_rule_changes) THEN RAISE EXCEPTION 'a rule was changed: keep V013';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_privacy.privacy_cases WHERE closed_by=opened_by) OR EXISTS(SELECT 1 FROM medicuria_privacy.legal_holds WHERE released_by=placed_by)
  OR EXISTS(SELECT 1 FROM medicuria_privacy.directives WHERE approval_mode<>'AT_DESK' AND (verified_by=creator_id OR activated_by IN (creator_id,verified_by)))
  OR EXISTS(SELECT 1 FROM medicuria_privacy.evidence_requests WHERE decided_by=requested_by) OR EXISTS(SELECT 1 FROM medicuria_privacy.evidence_settings WHERE decided_by=proposed_by)
  THEN RAISE EXCEPTION 'one person did both steps: keep V013';END IF;
END $u$;
DROP TRIGGER a_m32_case_person_rule ON medicuria_privacy.privacy_cases;
DROP TRIGGER a_m32_hold_person_rule ON medicuria_privacy.legal_holds;
DROP TRIGGER a_m32_verify_person_rule ON medicuria_privacy.directives;
DROP TRIGGER a_m32_activate_person_rule ON medicuria_privacy.directives;
DROP TRIGGER a_m32_evidence_person_rule ON medicuria_privacy.evidence_requests;
DROP TRIGGER a_m32_evidence_setting_person_rule ON medicuria_privacy.evidence_settings;
ALTER TABLE medicuria_privacy.privacy_cases DROP CONSTRAINT m32_case_closed_by_other,DROP CONSTRAINT m32_case_not_about_self,
 ADD CHECK(closed_by IS NULL OR closed_by<>opened_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_privacy.legal_holds DROP CONSTRAINT m32_hold_released_by_other,ADD CHECK(released_by IS NULL OR released_by<>placed_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_privacy.directives DROP CONSTRAINT m32_verifier_is_other,DROP CONSTRAINT m32_activator_is_other;
ALTER TABLE medicuria_privacy.directives
 ADD CONSTRAINT m32_verifier_is_other CHECK(approval_mode='AT_DESK' OR verified_by IS NULL OR verified_by<>creator_id),
 ADD CONSTRAINT m32_activator_is_other CHECK(approval_mode='AT_DESK' OR activated_by IS NULL OR (activated_by<>verified_by AND activated_by<>creator_id)),
 DROP COLUMN verified_alone_allowed,DROP COLUMN activated_alone_allowed;
ALTER TABLE medicuria_privacy.evidence_requests DROP CONSTRAINT m32_evidence_no_self_issue;
ALTER TABLE medicuria_privacy.evidence_requests ADD CONSTRAINT m32_evidence_no_self_issue CHECK(decided_by IS NULL OR decided_by<>requested_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_privacy.evidence_settings DROP CONSTRAINT m32_setting_four_eyes;
ALTER TABLE medicuria_privacy.evidence_settings ADD CONSTRAINT m32_setting_four_eyes CHECK(decided_by IS NULL OR decided_by<>proposed_by),DROP COLUMN single_person_allowed;
-- The three functions as V006 wrote them.
CREATE OR REPLACE FUNCTION medicuria_privacy.evidence_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decision text[] := ARRAY['state','decided_by','decision_command','decided_at','decision_reason','proof_id','signature_key_id','signature'];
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
DECLARE decision text[] := ARRAY['state','decided_by','decide_command','decided_at'];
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
 IF NOT FOUND OR r.state<>'PENDING' OR r.requested_by=NEW.approved_by
  OR jsonb_populate_record(NEW,r.claim) IS DISTINCT FROM NEW THEN
  RAISE EXCEPTION 'm32_evidence_requires_independent_request' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
DROP FUNCTION medicuria_privacy.person_rule_stamp();
DROP FUNCTION medicuria_privacy.person_rule_off(uuid,uuid,text);
DROP TABLE medicuria_privacy.person_rule_changes;
DROP FUNCTION medicuria_privacy.person_rule_change_guard();
COMMIT;
