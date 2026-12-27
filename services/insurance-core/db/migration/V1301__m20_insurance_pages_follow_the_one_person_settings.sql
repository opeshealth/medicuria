-- MEDICURIA M20 V1301 (additive): on the insurer and claim pages the hospital chooses, step by step, whether a second person is needed. Five settings, all shipped
-- on (another person, as before); each is changed by a proposal with a reason that another person approves (V538):
--   insurer_setup_second_person: an insurer opened or refused, its terms and its rules.
--   insurer_agreement_second_person: the insurer's answer to a request for its agreement.
--   claim_check_second_person: the check of a claim's codes and agreements before it is sent.
--   claim_payment_answer_second_person: the insurer's payment answer, and its answer to an appeal.
--   claim_write_off_second_person: giving up a refused claim.
-- register_single_person_allowed and claim_second_person_required keep their old meaning, the drawn registers only: no earlier decision of a hospital opens
-- a step here.
-- The setting in force is stamped on the row by the database itself (single_person_allowed) and the CHECK reads the stamp, so nobody can bypass it and an
-- old row never changes its meaning. Rows written before stay without the stamp: another person decided them.
-- Apply before the insurance service of the same release; the earlier service keeps working (it refuses more than the database does).
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person') AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));
-- May one person take both steps? The newest approved decision of that setting; none means no. Read under the caller's own row-level security.
CREATE FUNCTION medicuria_insurance.one_person_allowed(cell uuid,facility uuid,setting text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT NOT c.value FROM medicuria_insurance.register_setting_changes c WHERE c.cell_id=cell AND c.facility_id=facility
  AND c.setting_key=setting AND c.status='APPROVED' ORDER BY c.decided_at DESC LIMIT 1),false)
$f$;

ALTER TABLE medicuria_insurance.payers ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_insurance.payer_rules ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_insurance.payer_term_proposals ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_insurance.authorizations ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_insurance.claims ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_insurance.adjudications ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_insurance.appeals ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_insurance.claim_writeoff_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;

-- Stamps the setting at the moment a person decides, and keeps the stamp afterwards; a value sent by the caller is never used.
-- Arguments: the column of the person who decides, and the setting that counts.
CREATE FUNCTION medicuria_insurance.single_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decider text:=to_jsonb(NEW)->>TG_ARGV[0];earlier text;taken boolean;
BEGIN
 IF TG_OP='UPDATE' THEN earlier:=to_jsonb(OLD)->>TG_ARGV[0];END IF;
 -- An insurer put in use again and a claim checked again are new decisions, also by the same person.
 taken:=decider IS NOT NULL AND (decider IS DISTINCT FROM earlier
  OR TG_OP='UPDATE' AND (to_jsonb(NEW)->>'status') IS DISTINCT FROM (to_jsonb(OLD)->>'status') AND (to_jsonb(NEW)->>'status') IN('ACTIVE','VALIDATED'));
 IF taken THEN
  NEW.single_person_allowed:=medicuria_insurance.one_person_allowed(NEW.cell_id,NEW.facility_id,TG_ARGV[1]);
 ELSIF decider IS NULL OR TG_OP='INSERT' THEN NEW.single_person_allowed:=false;
 ELSE NEW.single_person_allowed:=OLD.single_person_allowed;
 END IF;
 RETURN NEW;
END $f$;
-- The name sorts before the guards of the tables: rule_guard reads the stamp.
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.payers
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('activated_by','insurer_setup_second_person');
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.payer_rules
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('reviewed_by','insurer_setup_second_person');
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.payer_term_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('decided_by','insurer_setup_second_person');
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.authorizations
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('decided_by','insurer_agreement_second_person');
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.claims
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('validated_by','claim_check_second_person');
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.adjudications
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('confirmed_by','claim_payment_answer_second_person');
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.appeals
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('decided_by','claim_payment_answer_second_person');
CREATE TRIGGER m20_a_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_insurance.claim_writeoff_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.single_person_stamp('decided_by','claim_write_off_second_person');

-- The checks "not the same person" are found by what they say, because the first schema gave them no name.
DO $c$ DECLARE t record;con record;n int;BEGIN
 FOR t IN SELECT * FROM (VALUES
   ('payers','%activated_by <> created_by%','payers_opened_by_another_person','status=''DRAFT'' OR (activated_by IS NOT NULL AND (activated_by<>created_by OR single_person_allowed))',false),
   ('payer_term_proposals','%decided_by <> proposed_by%','payer_terms_decided_by_another_person','decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed',false),
   ('authorizations','%decided_by <> submitted_by%','authorizations_answered_by_another_person','decided_by IS NULL OR submitted_by IS NULL OR decided_by<>submitted_by OR single_person_allowed',false),
   ('authorizations','%decided_by <> created_by%','m20_auth_decider_not_drafter','decided_by IS NULL OR decided_by<>created_by OR single_person_allowed',true),
   ('claims','%validated_by <> prepared_by%','claims_checked_by_another_person','validated_by IS NULL OR validated_by<>prepared_by OR single_person_allowed',false),
   ('adjudications','%confirmed_by <> recorded_by%','adjudications_confirmed_by_another_person','confirmed_by IS NULL OR confirmed_by<>recorded_by OR single_person_allowed',false),
   ('appeals','%decided_by <> submitted_by%','appeals_answered_by_another_person','decided_by IS NULL OR decided_by<>submitted_by OR single_person_allowed',false),
   ('claim_writeoff_requests','%decided_by <> requested_by%','claim_writeoffs_decided_by_another_person','decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed',false)
  ) v(tbl,says,name,rule,old_rows_unchecked) LOOP
  n:=0;
  FOR con IN SELECT conname FROM pg_constraint WHERE conrelid=('medicuria_insurance.'||t.tbl)::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE t.says LOOP
   EXECUTE format('ALTER TABLE medicuria_insurance.%I DROP CONSTRAINT %I',t.tbl,con.conname);n:=n+1;
  END LOOP;
  IF n<>1 THEN RAISE EXCEPTION 'V1301: expected one check % on %, found %',t.says,t.tbl,n;END IF;
  EXECUTE format('ALTER TABLE medicuria_insurance.%I ADD CONSTRAINT %I CHECK(%s)%s',t.tbl,t.name,t.rule,CASE WHEN t.old_rows_unchecked THEN ' NOT VALID' ELSE '' END);
 END LOOP;
END $c$;

CREATE OR REPLACE FUNCTION medicuria_insurance.rule_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.payer_id,NEW.rule_kind,NEW.code_system,NEW.code,NEW.description,
   NEW.requires_authorization,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.payer_id,OLD.rule_kind,OLD.code_system,OLD.code,OLD.description,
   OLD.requires_authorization,OLD.created_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_rule_is_append_only' USING ERRCODE='23514';END IF;
 -- Either a review (PROPOSED -> APPROVED/REFUSED, by another person unless the stamp of the setting allows one person; nothing else changes)
 -- or a retirement (only retired_at is set).
 IF OLD.review_status='PROPOSED' AND NEW.review_status IN('APPROVED','REFUSED') THEN
  IF NEW.reviewed_by IS NULL OR (NEW.reviewed_by=OLD.created_by AND NOT NEW.single_person_allowed) OR NEW.reviewed_at IS NULL
     OR NEW.retired_at IS DISTINCT FROM OLD.retired_at OR OLD.retired_at IS NOT NULL
  THEN RAISE EXCEPTION 'm20_rule_review_needs_second_person' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.review_status IS DISTINCT FROM OLD.review_status OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR OLD.retired_at IS NOT NULL OR NEW.retired_at IS NULL
 THEN RAISE EXCEPTION 'm20_rule_is_append_only' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
