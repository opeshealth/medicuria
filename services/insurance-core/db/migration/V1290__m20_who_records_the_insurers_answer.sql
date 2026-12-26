-- MEDICURIA M20 V1290 (additive): who records the insurer's answer is the hospital's choice (insurer_answer_recorder): the finance manager (as before),
-- the insurance officer, or both. The change goes through the same two-person proposal as the other register settings (V538).
-- The job for which an answer was recorded is stamped on the row, and the database checks it against the setting in force. Rows written before stay without a stamp.
-- Apply before the insurance service of the same release; the earlier service keeps working (an answer without a stamp counts as the finance manager's).
BEGIN;
ALTER TABLE medicuria_insurance.register_setting_changes ADD COLUMN text_value varchar(24);
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key='register_single_person_allowed' AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));
CREATE OR REPLACE FUNCTION medicuria_insurance.register_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.status<>'PROPOSED' OR NEW.status NOT IN('APPROVED','REJECTED')
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.setting_key,NEW.value,NEW.int_value,NEW.text_value,NEW.reason,NEW.proposed_by,NEW.command_id,NEW.proposed_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.setting_key,OLD.value,OLD.int_value,OLD.text_value,OLD.reason,OLD.proposed_by,OLD.command_id,OLD.proposed_at)
 THEN RAISE EXCEPTION 'm20_register_setting_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_insurance.authorizations ADD COLUMN answered_as varchar(20) CHECK(answered_as IN('FINANCE_MANAGER','INSURANCE_OFFICER'));
ALTER TABLE medicuria_insurance.register_steps ADD COLUMN answered_as varchar(20) CHECK(answered_as IN('FINANCE_MANAGER','INSURANCE_OFFICER'));

-- Refuses an answer recorded for a job the hospital did not choose. Read under the caller's own row-level security.
CREATE FUNCTION medicuria_insurance.insurer_answer_allowed(cell uuid,facility uuid,side text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT c.text_value FROM medicuria_insurance.register_setting_changes c WHERE c.cell_id=cell AND c.facility_id=facility
  AND c.setting_key='insurer_answer_recorder' AND c.status='APPROVED' ORDER BY c.decided_at DESC LIMIT 1),'FINANCE_MANAGER') IN(side,'EITHER')
$f$;
CREATE FUNCTION medicuria_insurance.authorization_answer_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.status IN('APPROVED','DENIED') AND OLD.status='SUBMITTED' THEN
  NEW.answered_as:=COALESCE(NEW.answered_as,'FINANCE_MANAGER');
  IF NOT medicuria_insurance.insurer_answer_allowed(NEW.cell_id,NEW.facility_id,NEW.answered_as)
  THEN RAISE EXCEPTION 'm20_answer_recorder_other_job' USING ERRCODE='23514';END IF;
 ELSIF NEW.answered_as IS DISTINCT FROM OLD.answered_as THEN RAISE EXCEPTION 'm20_answer_recorder_frozen' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_authorization_answer_guard BEFORE UPDATE ON medicuria_insurance.authorizations
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.authorization_answer_guard();
-- The steps of the drawn registers: the officer also never answers a request they wrote or sent, unless one person may take both steps.
CREATE FUNCTION medicuria_insurance.register_answer_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE request uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_insurance.register_transitions t WHERE t.screen=NEW.screen AND t.step=NEW.step AND t.from_status=NEW.from_status
   AND t.permission='m20:auth_record') THEN
  IF NEW.answered_as IS NOT NULL THEN RAISE EXCEPTION 'm20_answer_recorder_not_an_answer' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 NEW.answered_as:=COALESCE(NEW.answered_as,'FINANCE_MANAGER');
 IF NOT medicuria_insurance.insurer_answer_allowed(NEW.cell_id,NEW.facility_id,NEW.answered_as)
 THEN RAISE EXCEPTION 'm20_answer_recorder_other_job' USING ERRCODE='23514';END IF;
 IF NEW.answered_as='INSURANCE_OFFICER' AND NOT NEW.single_person_allowed AND (NEW.screen,NEW.step) IN(('preauth','a1'),('preauth','a2'),('tracking','a1')) THEN
  SELECT COALESCE(c.source_case,c.id) INTO request FROM medicuria_insurance.register_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.id=NEW.case_id;
  IF EXISTS(SELECT 1 FROM medicuria_insurance.register_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.id=request AND c.created_by=NEW.actor_id)
   OR EXISTS(SELECT 1 FROM medicuria_insurance.register_steps s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.case_id=request AND s.step='a0' AND s.actor_id=NEW.actor_id)
  THEN RAISE EXCEPTION 'm20_answer_own_request' USING ERRCODE='23514';END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_register_answer_guard BEFORE INSERT ON medicuria_insurance.register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_answer_guard();
COMMIT;
