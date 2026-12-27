-- Undo of V570. Run by a person, only after the earlier referrals-core runs again. It stops when something was recorded that only V570 can hold.
-- The migrator's list still names V570 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_referral.register_setting_changes,medicuria_referral.register_cases,medicuria_referral.register_reminders,medicuria_referral.referral_escalations IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_referral.register_setting_changes WHERE setting_key IN('referral_settings_second_person','referral_form_consent_required','referral_escalation_second_person','referral_reply_days_1','referral_reply_days_2','referral_reply_days_3') OR second_person IS FALSE)
 THEN RAISE EXCEPTION 'settings of V570 were changed: keep V570';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_referral.register_cases WHERE consent_proof_id IS NOT NULL) THEN RAISE EXCEPTION 'consents are recorded on referral forms: keep V570';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_referral.referral_escalations WHERE second_person_required IS FALSE) THEN RAISE EXCEPTION 'escalations were confirmed by one person: keep V570';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_referral.register_reminders WHERE referral_id IS NOT NULL) THEN RAISE EXCEPTION 'reminders of referrals are recorded: keep V570';END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_referral.register_reminder_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.state<>'PENDING'
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.case_version,NEW.setting_key,NEW.limit_value,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.case_id,OLD.case_version,OLD.setting_key,OLD.limit_value,OLD.created_at)
 THEN RAISE EXCEPTION 'm16_register_reminder_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
DROP INDEX medicuria_referral.m16_register_reminders_one_referral;
DROP INDEX medicuria_referral.m16_register_reminders_referral;
ALTER TABLE medicuria_referral.register_reminders DROP CONSTRAINT register_reminders_one_subject,DROP CONSTRAINT register_reminders_referral,
 DROP COLUMN referral_id,DROP COLUMN referral_facility,ALTER COLUMN case_id SET NOT NULL;
DROP TRIGGER a_m16_escalation_second_stamp ON medicuria_referral.referral_escalations;
DROP FUNCTION medicuria_referral.escalation_second_stamp();
DROP FUNCTION medicuria_referral.escalation_needs_second(uuid,uuid);
ALTER TABLE medicuria_referral.referral_escalations DROP CONSTRAINT referral_escalations_independent,DROP COLUMN second_person_required,
 ADD CHECK(acknowledged_by IS NULL OR acknowledged_by<>raised_by);
DROP FUNCTION medicuria_referral.form_consent(uuid,uuid,uuid,text,uuid);
DROP FUNCTION medicuria_referral.plain_name(text);
DROP TRIGGER a_m16_register_case_consent_stamp ON medicuria_referral.register_cases;
DROP FUNCTION medicuria_referral.register_case_consent_stamp();
DROP INDEX medicuria_referral.m16_register_cases_consent;
ALTER TABLE medicuria_referral.register_cases DROP CONSTRAINT register_cases_consent_when_required,DROP CONSTRAINT register_cases_consent_proof,
 DROP COLUMN consent_required,DROP COLUMN consent_proof_id;
DROP TRIGGER a_m16_setting_second_stamp ON medicuria_referral.register_setting_changes;
DROP FUNCTION medicuria_referral.register_setting_second_stamp();
DROP FUNCTION medicuria_referral.referral_settings_need_second(uuid,uuid);
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_independent,DROP CONSTRAINT register_setting_changes_setting_key_check,
 DROP CONSTRAINT register_setting_changes_value_shape,DROP COLUMN second_person;
ALTER TABLE medicuria_referral.register_setting_changes
 ADD CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','urgent_referral_answer_hours','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose','referral_second_person','referral_consent_required')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose','referral_second_person','referral_consent_required') AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='urgent_referral_answer_hours' AND value IS NULL AND int_value BETWEEN 1 AND 168));
COMMIT;
