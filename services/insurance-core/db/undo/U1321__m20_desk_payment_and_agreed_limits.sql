-- Undo of V1321, by a person, after the insurance service of the earlier release runs again. It stops while a payment posted to billing or a decision
-- about claim_over_agreement exists: neither is ever deleted.
BEGIN;
SET LOCAL lock_timeout='10s';
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_insurance.register_settlements) THEN RAISE EXCEPTION 'U1321: payments posted to billing exist and are kept';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_insurance.register_setting_changes WHERE setting_key='claim_over_agreement') THEN RAISE EXCEPTION 'U1321: decisions about claim_over_agreement exist and are kept';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_insurance.claim_validations WHERE over_agreement) THEN RAISE EXCEPTION 'U1321: checks that found a claim over its agreement exist and are kept';END IF;
END $c$;
DROP TRIGGER m20_claim_over_agreement_refused ON medicuria_insurance.claim_validations;
DROP FUNCTION medicuria_insurance.claim_over_agreement_refused();
ALTER TABLE medicuria_insurance.claim_validations DROP COLUMN over_agreement;
DROP FUNCTION medicuria_insurance.claim_over_agreement(uuid,uuid);
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person','reception_records_cover')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person','reception_records_cover') AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));
DROP TABLE medicuria_insurance.register_settlements;
DROP FUNCTION medicuria_insurance.register_settlement_within_claim();
COMMIT;
