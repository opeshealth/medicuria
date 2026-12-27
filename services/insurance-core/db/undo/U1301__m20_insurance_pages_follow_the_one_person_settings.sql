-- Undo of V1301, by a person, after the earlier insurance service runs again. It stops when one person took both steps somewhere, or when
-- somebody proposed a value of one of the five new settings: the earlier checks would refuse those rows, and what was decided must not be lost.
BEGIN;
SET LOCAL lock_timeout='10s';
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_insurance.payers WHERE status<>'DRAFT' AND activated_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.payer_rules WHERE single_person_allowed AND reviewed_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.payer_term_proposals WHERE decided_by=proposed_by)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.authorizations WHERE single_person_allowed AND decided_by IN(submitted_by,created_by))
  OR EXISTS(SELECT 1 FROM medicuria_insurance.claims WHERE validated_by=prepared_by)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.adjudications WHERE confirmed_by=recorded_by)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.appeals WHERE decided_by=submitted_by)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.claim_writeoff_requests WHERE decided_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.register_setting_changes WHERE setting_key IN('insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person'))
 THEN RAISE EXCEPTION 'one person took both steps, or the hospital used the new setting: keep V1301';END IF;
END $u$;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.payers;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.payer_rules;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.payer_term_proposals;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.authorizations;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.claims;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.adjudications;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.appeals;
DROP TRIGGER m20_a_single_person_stamp ON medicuria_insurance.claim_writeoff_requests;
ALTER TABLE medicuria_insurance.payers DROP CONSTRAINT payers_opened_by_another_person,
 ADD CHECK(status='DRAFT' OR (activated_by IS NOT NULL AND activated_by<>created_by)),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_insurance.payer_term_proposals DROP CONSTRAINT payer_terms_decided_by_another_person,
 ADD CHECK(decided_by IS NULL OR decided_by<>proposed_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_insurance.authorizations DROP CONSTRAINT authorizations_answered_by_another_person,
 DROP CONSTRAINT m20_auth_decider_not_drafter,
 ADD CHECK(decided_by IS NULL OR submitted_by IS NULL OR decided_by<>submitted_by),
 ADD CONSTRAINT m20_auth_decider_not_drafter CHECK(decided_by IS NULL OR decided_by<>created_by) NOT VALID,DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_insurance.claims DROP CONSTRAINT claims_checked_by_another_person,
 ADD CHECK(validated_by IS NULL OR validated_by<>prepared_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_insurance.adjudications DROP CONSTRAINT adjudications_confirmed_by_another_person,
 ADD CHECK(confirmed_by IS NULL OR confirmed_by<>recorded_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_insurance.appeals DROP CONSTRAINT appeals_answered_by_another_person,
 ADD CHECK(decided_by IS NULL OR decided_by<>submitted_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_insurance.claim_writeoff_requests DROP CONSTRAINT claim_writeoffs_decided_by_another_person,
 ADD CHECK(decided_by IS NULL OR decided_by<>requested_by),DROP COLUMN single_person_allowed;
-- The guard of V138.
CREATE OR REPLACE FUNCTION medicuria_insurance.rule_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.payer_id,NEW.rule_kind,NEW.code_system,NEW.code,NEW.description,
   NEW.requires_authorization,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.payer_id,OLD.rule_kind,OLD.code_system,OLD.code,OLD.description,
   OLD.requires_authorization,OLD.created_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_rule_is_append_only' USING ERRCODE='23514';END IF;
 -- Either a review (PROPOSED -> APPROVED/REFUSED by another person, nothing else changes) or a retirement (only retired_at is set).
 IF OLD.review_status='PROPOSED' AND NEW.review_status IN('APPROVED','REFUSED') THEN
  IF NEW.reviewed_by IS NULL OR NEW.reviewed_by=OLD.created_by OR NEW.reviewed_at IS NULL
     OR NEW.retired_at IS DISTINCT FROM OLD.retired_at OR OLD.retired_at IS NOT NULL
  THEN RAISE EXCEPTION 'm20_rule_review_needs_second_person' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.review_status IS DISTINCT FROM OLD.review_status OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR OLD.retired_at IS NOT NULL OR NEW.retired_at IS NULL
 THEN RAISE EXCEPTION 'm20_rule_is_append_only' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_insurance.payer_rules DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_insurance.single_person_stamp();
DROP FUNCTION medicuria_insurance.one_person_allowed(uuid,uuid,text);
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder','claim_second_person_required')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','claim_second_person_required') AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));
COMMIT;
