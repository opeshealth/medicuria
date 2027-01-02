-- Undo of V1303, by a person, after the earlier insurance service runs again. It stops when the hospital used the setting or the desk recorded a cover:
-- the earlier checks would refuse those rows, and what was decided and recorded must not be lost.
BEGIN;
SET LOCAL lock_timeout='10s';
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_insurance.coverages WHERE recorded_at_desk)
  OR EXISTS(SELECT 1 FROM medicuria_insurance.register_setting_changes WHERE setting_key='reception_records_cover')
 THEN RAISE EXCEPTION 'the hospital used the setting, or the desk recorded a cover: keep V1303';END IF;
END $u$;
DROP TRIGGER m20_desk_cover_mark_is_kept ON medicuria_insurance.coverages;
DROP TRIGGER m20_desk_cover_needs_the_setting ON medicuria_insurance.coverages;
DROP FUNCTION medicuria_insurance.desk_cover_mark_is_kept();
DROP FUNCTION medicuria_insurance.desk_cover_needs_the_setting();
ALTER TABLE medicuria_insurance.coverages DROP COLUMN recorded_at_desk;
DROP FUNCTION medicuria_insurance.reception_records_cover(uuid,uuid);
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person') AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));
COMMIT;
