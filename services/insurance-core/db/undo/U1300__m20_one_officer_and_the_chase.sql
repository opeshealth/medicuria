-- Undo of V1300, by a person, after the earlier insurance service runs again. It stops when the hospital has decided the setting or a person
-- approved their own claim: those facts must not be lost.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_insurance.register_setting_changes WHERE setting_key='claim_second_person_required')
  OR EXISTS(SELECT 1 FROM medicuria_insurance.register_steps WHERE self_approved)
 THEN RAISE EXCEPTION 'the hospital used this setting: keep V1300';END IF;
END $u$;
UPDATE medicuria_insurance.register_transitions SET permission='m20:auth_record' WHERE screen='tracking' AND step='a0' AND from_status='PROGRESS';
ALTER TABLE medicuria_insurance.register_steps DROP COLUMN self_approved;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key='register_single_person_allowed' AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));
COMMIT;
